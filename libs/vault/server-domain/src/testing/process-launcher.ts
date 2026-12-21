// A launcher for the `vault run` specs that runs each exec as a real local process, the way
// the launcher runs it in the agent container: argv as given (no shell), env and stdin from the
// request, output streamed as it comes, `kill` sends the signal. It stands behind the fake
// launcher HTTP API, so the server's real launcher client talks to it.
import {
  ContainerName,
  execIdFor,
  NDJSON_CONTENT_TYPE,
  type ExecRequest,
} from '@taube-bot/platform/launcher-contracts';
import { randomUUID } from 'node:crypto';

/** The image's `PATH` stands in for the container's. */
const PATH = process.env['PATH'] ?? '/usr/bin:/bin';

type Spawned = ReturnType<typeof Bun.spawn<'pipe' | 'ignore', 'pipe', 'pipe'>>;

async function pipeStream(
  source: ReadableStream<Uint8Array>,
  stream: 'stdout' | 'stderr',
  send: (frame: unknown) => void,
): Promise<void> {
  const decoder = new TextDecoder();
  for await (const chunk of source) {
    const data = decoder.decode(chunk, { stream: true });
    if (data !== '') send({ type: 'output', stream, data });
  }
}

function spawn(request: ExecRequest): Spawned {
  const child = Bun.spawn(request.argv, {
    cwd: request.cwd ?? '/',
    env: { PATH, ...request.env },
    stdin: request.stdin === undefined ? 'ignore' : 'pipe',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const { stdin } = child;
  if (request.stdin !== undefined && stdin !== undefined && typeof stdin !== 'number') {
    void stdin.write(request.stdin);
    void stdin.end();
  }
  return child;
}

function frames(execId: string, child: Spawned): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (frame: unknown) =>
        controller.enqueue(encoder.encode(`${JSON.stringify(frame)}\n`));
      send({ type: 'started', execId });
      await Promise.all([
        pipeStream(child.stdout, 'stdout', send),
        pipeStream(child.stderr, 'stderr', send),
      ]);
      send({ type: 'exit', exitCode: await child.exited });
      controller.close();
    },
  });
  return new Response(body, { headers: { 'Content-Type': NDJSON_CONTENT_TYPE } });
}

/** What the handlers read of a fake launcher call; the spec passes them to `startFakeLauncher`. */
interface LauncherCall {
  readonly params: Readonly<Record<string, string>>;
  readonly body: unknown;
}

type CallHandler = (call: LauncherCall) => Response;

export interface ProcessLauncher {
  readonly handlers: { readonly exec: CallHandler; readonly kill: CallHandler };
  /** The exec requests as the launcher got them, values included. */
  readonly requests: ExecRequest[];
}

/** Handlers for `startFakeLauncher` that run every exec as a local process. */
export function processLauncher(): ProcessLauncher {
  const running = new Map<string, Spawned>();
  const requests: ExecRequest[] = [];
  return {
    requests,
    handlers: {
      exec: (call) => {
        const request = call.body as ExecRequest;
        requests.push(request);
        const execId = execIdFor(ContainerName.parse(call.params['name']), randomUUID());
        const child = spawn(request);
        running.set(execId, child);
        return frames(execId, child);
      },
      kill: (call) => {
        running.get(call.params['execId'] ?? '')?.kill('SIGKILL');
        return new Response(null, { status: 204 });
      },
    },
  };
}
