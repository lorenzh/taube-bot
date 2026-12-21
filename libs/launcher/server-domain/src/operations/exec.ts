import {
  execContainer,
  execIdFor,
  LAUNCHER_ERROR,
  type ContainerName,
  type ExecId,
  type ExecRequest,
  type KillSignal,
} from '@taube-bot/platform/launcher-contracts';
import type { ExecCreateBody, ExecStream } from '@taube-bot/launcher/server-data';
import { err, ok } from '@taube-bot/shared/contracts';
import { EXEC_ID_ENV } from '../template/template.constants';
import { fromDocker, type ExecSession, type LauncherContext, type LauncherResult } from './context';
import { execFrames } from './exec-frames';
import { KILL_SCRIPT } from './kill-script';
import { inspectManaged } from './managed';

const EXEC_FAILURES = {
  'not-found': LAUNCHER_ERROR.containerNotFound,
  conflict: LAUNCHER_ERROR.containerNotRunning,
} as const;

function execBody(execId: ExecId, request: ExecRequest): ExecCreateBody {
  const env = Object.entries(request.env ?? {}).filter(([key]) => key !== EXEC_ID_ENV);
  const tty = request.tty === true;
  return {
    Cmd: request.argv,
    Env: [...env.map(([key, value]) => `${key}=${value}`), `${EXEC_ID_ENV}=${execId}`],
    ...(request.cwd === undefined ? {} : { WorkingDir: request.cwd }),
    Tty: tty,
    AttachStdin: tty || request.stdin !== undefined,
    AttachStdout: true,
    AttachStderr: true,
  };
}

async function open(
  context: LauncherContext,
  name: ContainerName,
  body: ExecCreateBody,
): Promise<LauncherResult<{ dockerExecId: string; stream: ExecStream }>> {
  const managed = await inspectManaged(context, name);
  if (!managed.ok) return managed;
  const created = fromDocker(await context.docker.createExec(name, body), EXEC_FAILURES);
  if (!created.ok) return created;
  const stream = fromDocker(await context.docker.startExec(created.value, body.Tty), EXEC_FAILURES);
  return stream.ok ? ok({ dockerExecId: created.value, stream: stream.value }) : stream;
}

/** Writes the initial stdin; without a TTY stdin then gets end-of-file. */
async function feedStdin(stream: ExecStream, request: ExecRequest): Promise<void> {
  if (request.stdin !== undefined) await stream.write(request.stdin);
  if (request.tty !== true && request.stdin !== undefined) await stream.closeStdin();
}

/**
 * Runs `argv` in an `agent-*` or `login-*` container (spec §8.1); other names
 * never reach here. Never logs `env` or `stdin`: they may hold vault values or
 * the agent API token (spec §5.3, §8.2).
 */
export async function exec(
  context: LauncherContext,
  name: ContainerName,
  request: ExecRequest,
): Promise<LauncherResult<ExecSession>> {
  const execId = execIdFor(name, context.randomUuid());
  const opened = await open(context, name, execBody(execId, request));
  if (!opened.ok) return opened;
  const { dockerExecId, stream } = opened.value;
  context.logger.info('exec started', { container: name, execId, command: request.argv[0] });
  await feedStdin(stream, request);
  if (request.tty === true) context.ttyExecs.set(execId, stream);
  const forget = (): boolean => context.ttyExecs.delete(execId);
  const frames = execFrames({ context, execId, dockerExecId, stream, onEnd: forget });
  // A caller that leaves before reading never runs the frames' cleanup.
  const detach = (): void => {
    forget();
    stream.detach();
  };
  return ok({ execId, frames, detach });
}

/** More input for a running exec with a TTY, such as a login code (spec §11.7). */
export async function input(
  context: LauncherContext,
  execId: ExecId,
  data: string,
): Promise<LauncherResult<undefined>> {
  const stream = context.ttyExecs.get(execId);
  if (stream === undefined) return err(LAUNCHER_ERROR.execNotFound);
  await stream.write(data);
  return ok(undefined);
}

/** Reads output nobody needs until the process ends. */
async function drain(output: AsyncIterable<unknown>): Promise<void> {
  const iterator = output[Symbol.asyncIterator]();
  while ((await iterator.next()).done !== true) {
    // Nothing to keep.
  }
}

/** Signals every process of the exec, its children included; an ended exec is a no-op. */
export async function kill(
  context: LauncherContext,
  execId: ExecId,
  signal: KillSignal,
): Promise<LauncherResult<undefined>> {
  const opened = await open(context, execContainer(execId), {
    Cmd: ['sh', '-c', KILL_SCRIPT, 'sh', execId, signal],
    Env: [],
    Tty: false,
    AttachStdin: false,
    AttachStdout: true,
    AttachStderr: true,
  });
  if (!opened.ok) return opened;
  await drain(opened.value.stream.output);
  context.logger.info('exec killed', { execId, signal });
  return ok(undefined);
}
