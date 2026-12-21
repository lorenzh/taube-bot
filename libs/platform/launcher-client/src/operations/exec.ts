import {
  ExecFrame,
  ExecId,
  ExecInputRequest,
  KillRequest,
  LAUNCHER_ROUTES,
  type ContainerName,
  type ExecRequest,
  type KillSignal,
} from '@taube-bot/platform/launcher-contracts';
import { err, ok } from '@taube-bot/shared/contracts';
import {
  LAUNCHER_CLIENT_ERROR,
  type LauncherClientErrorCode,
  type LauncherClientResult,
} from '../error-codes.constants';
import { routePath } from '../http/paths';
import type { Transport } from '../http/transport';
import { streamItems } from '../stream/items';
import type { StreamOptions } from './events';

/** A frame after `started`; the last one is `exit` or `error`. */
export type ExecClientFrame =
  | Extract<ExecFrame, { type: 'output' | 'exit' }>
  | { readonly type: 'error'; readonly code: LauncherClientErrorCode };

export interface ExecSession {
  readonly execId: ExecId;
  /**
   * stdout and stderr as they come, then one last `exit` or `error` frame. A broken
   * connection, a bad frame or a stream that ends early becomes that `error` frame, so
   * the iteration never hangs. When the caller aborts, it ends without a last frame;
   * the process in the container keeps running until `kill` or a container stop.
   */
  readonly frames: AsyncIterable<ExecClientFrame>;
  /** More stdin for an exec started with `tty` (spec §11.7). */
  input(data: string): Promise<LauncherClientResult<undefined>>;
  kill(signal?: KillSignal): Promise<LauncherClientResult<undefined>>;
}

export interface ExecOperations {
  /**
   * Runs a command in an `agent-*` or `login-*` container. Resolves once the launcher
   * has started it, with the session; a failure before that comes back as a result.
   * The request may hold `env` and `stdin` with vault values: the client sends it and
   * keeps no copy.
   */
  exec(
    name: ContainerName,
    request: ExecRequest,
    options?: StreamOptions,
  ): Promise<LauncherClientResult<ExecSession>>;
  input(execId: ExecId, data: string): Promise<LauncherClientResult<undefined>>;
  kill(execId: ExecId, signal?: KillSignal): Promise<LauncherClientResult<undefined>>;
}

const done = async (): Promise<LauncherClientResult<undefined>> => ok(undefined);

async function* clientFrames(
  items: AsyncGenerator<LauncherClientResult<ExecFrame>>,
  signal: AbortSignal | undefined,
): AsyncGenerator<ExecClientFrame> {
  for await (const item of items) {
    if (!item.ok) return yield { type: 'error', code: item.code };
    // A second `started` is not in the protocol.
    if (item.value.type === 'started')
      return yield { type: 'error', code: LAUNCHER_CLIENT_ERROR.invalidResponse };
    yield item.value;
    if (item.value.type !== 'output') return;
  }
  if (signal?.aborted !== true) yield { type: 'error', code: LAUNCHER_CLIENT_ERROR.interrupted };
}

/** Reads the `started` frame; everything else before it is a failure. */
async function startedExecId(
  items: AsyncGenerator<LauncherClientResult<ExecFrame>>,
): Promise<LauncherClientResult<ExecId>> {
  const first = await items.next();
  if (first.done === true) return err(LAUNCHER_CLIENT_ERROR.interrupted);
  if (!first.value.ok) return first.value;
  return first.value.value.type === 'started'
    ? ok(first.value.value.execId)
    : err(LAUNCHER_CLIENT_ERROR.invalidResponse);
}

type Controls = Pick<ExecOperations, 'input' | 'kill'>;

function controls(transport: Transport): Controls {
  return {
    input: (execId, data) =>
      transport.run(
        {
          method: 'POST',
          path: routePath(LAUNCHER_ROUTES.input, { execId }),
          body: { data } satisfies ExecInputRequest,
        },
        done,
      ),
    kill: (execId, signal = 'TERM') =>
      transport.run(
        {
          method: 'POST',
          path: routePath(LAUNCHER_ROUTES.kill, { execId }),
          body: { signal } satisfies KillRequest,
        },
        done,
      ),
  };
}

/** Waits for `started`, then hands the rest of the stream to the session. */
async function openSession(
  response: Response,
  signal: AbortSignal | undefined,
  { input, kill }: Controls,
): Promise<LauncherClientResult<ExecSession>> {
  const items = streamItems(response, ExecFrame, signal);
  const started = await startedExecId(items);
  if (!started.ok) {
    await items.return(undefined);
    return started;
  }
  const execId = started.value;
  return ok({
    execId,
    frames: clientFrames(items, signal),
    input: (data) => input(execId, data),
    kill: (killSignal) => kill(execId, killSignal),
  });
}

export function execOperations(transport: Transport): ExecOperations {
  const exec = controls(transport);
  return {
    ...exec,
    exec: (name, request, { signal } = {}) =>
      transport.run(
        { method: 'POST', path: routePath(LAUNCHER_ROUTES.exec, { name }), body: request, signal },
        (response) => openSession(response, signal, exec),
      ),
  };
}
