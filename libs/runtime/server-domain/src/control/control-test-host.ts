// Test helper: a host behind the fake launcher API. It keeps containers, answers the execs
// of a start and sends container events like Docker does. Specs start the fake launcher
// (`@taube-bot/platform/launcher-client/testing`) with `handlers`.
import type { ExecRequest, LauncherErrorCode } from '@taube-bot/platform/launcher-contracts';
import { randomUUID } from 'node:crypto';

export interface HostCall {
  readonly operation: string;
  readonly params: Readonly<Record<string, string>>;
  readonly body: unknown;
}

type Handler = (call: HostCall) => Response | Promise<Response>;

/** How the next setup script of a kind ends: an exit code, or it hangs and ignores kills. */
export type SetupBehaviour = number | 'hang';

export interface FakeHost {
  readonly handlers: Readonly<Record<string, Handler>>;
  /** Exec requests in order. */
  readonly execs: ExecRequest[];
  readonly kills: string[];
  readonly setup: { global: SetupBehaviour; agent: SetupBehaviour };
  /** Exit code of every `taube config set`. */
  taubeConfigExit: number;
  /** Runs when `ensure` is called, before it answers. */
  onEnsure: (() => void) | undefined;
  /** The launcher's answer to the next `ensure` or `start`. */
  readonly failNext: { ensure?: LauncherErrorCode; start?: LauncherErrorCode };
  /** Sends a container event as Docker would. */
  emit(type: 'create' | 'start' | 'die' | 'oom', name: string): void;
  /** Ends the event stream; the server has to open it again. */
  breakEvents(): void;
  /** The container ends without an event, e.g. while the event stream is down. */
  crashQuietly(name: string): void;
  isRunning(name: string): boolean;
}

const encoder = new TextEncoder();
const line = (value: unknown) => encoder.encode(`${JSON.stringify(value)}\n`);
const ndjson = (body: ReadableStream<Uint8Array>) =>
  new Response(body, { headers: { 'Content-Type': 'application/x-ndjson' } });
const json = (body: unknown, status = 200) => Response.json(body, { status });
const failure = (code: LauncherErrorCode, status = 409) => json({ code }, status);
const noContent = () => new Response(null, { status: 204 });

export const PHASE_LINES = [
  {
    phase: 'shared-files',
    at: '2026-12-21T09:30:01.000Z',
    codexConfigSha256: 'ab12',
    codexAgentsTarget: null,
  },
  { phase: 'links', at: '2026-12-21T09:30:01.000Z' },
  { phase: 'cleanup', at: '2026-12-21T09:30:02.000Z' },
  { phase: 'init-done', at: '2026-12-21T09:30:02.000Z', taubeVersion: '0.9.0' },
];

interface Container {
  readonly id: string;
  running: boolean;
}

/** An exec stream: the lines, then the end, or with `hold` a process that never ends. */
function execStream(name: string, chunks: readonly unknown[], hold: boolean) {
  const execId = `${name}.${randomUUID()}`;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of [{ type: 'started', execId }, ...chunks]) controller.enqueue(line(chunk));
      if (!hold) controller.close();
    },
  });
  return ndjson(body);
}

const output = (data: string) => ({ type: 'output', stream: 'stdout', data });

function execAnswer(host: FakeHost, name: string, request: ExecRequest) {
  const [command, argument] = request.argv;
  if (command === 'taube-bot-setup') {
    const behaviour = argument === 'agent' ? host.setup.agent : host.setup.global;
    if (behaviour === 'hang') return execStream(name, [output('installing\n')], true);
    return execStream(
      name,
      [output(`setup ${argument}\n`), { type: 'exit', exitCode: behaviour }],
      false,
    );
  }
  if (command === 'taube') {
    return execStream(name, [{ type: 'exit', exitCode: host.taubeConfigExit }], false);
  }
  if (request.argv.join(' ').includes('init-done')) {
    const phases = PHASE_LINES.map((phase) => `${JSON.stringify(phase)}\n`).join('');
    return execStream(name, [output(phases), { type: 'exit', exitCode: 0 }], false);
  }
  return execStream(name, [{ type: 'exit', exitCode: 0 }], false);
}

function eventStream() {
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const open = () =>
    ndjson(new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) }));
  const send = (value: unknown) => controller?.enqueue(line(value));
  const end = () => {
    controller?.close();
    controller = undefined;
  };
  return { open, send, end };
}

const nameOf = (call: HostCall) => call.params['name'] ?? '';
const roleOf = (name: string) => (name === 'agent-taube' ? 'taube' : 'agent');

interface HostState {
  readonly host: FakeHost;
  readonly containers: Map<string, Container>;
  readonly setRunning: (name: string, running: boolean, type: 'start' | 'die') => void;
}

/** The launcher's answer the test asked for, once. */
function takeFailure(failNext: FakeHost['failNext'], operation: 'ensure' | 'start') {
  const code = failNext[operation];
  delete failNext[operation];
  return code === undefined ? undefined : failure(code);
}

function lifecycleHandlers({ host, containers, setRunning }: HostState) {
  let created = 0;
  return {
    ensure(call: HostCall) {
      host.onEnsure?.();
      const name = nameOf(call);
      const known = containers.get(name);
      const refused = takeFailure(host.failNext, 'ensure');
      if (refused !== undefined) return refused;
      if (known !== undefined) return json({ action: 'unchanged', containerId: known.id });
      const id = `c0ffee${String(++created).padStart(2, '0')}`;
      containers.set(name, { id, running: false });
      host.emit('create', name);
      return json({ action: 'created', containerId: id });
    },
    start(call: HostCall) {
      const refused = takeFailure(host.failNext, 'start');
      if (refused !== undefined) return refused;
      setRunning(nameOf(call), true, 'start');
      return noContent();
    },
    stop(call: HostCall) {
      setRunning(nameOf(call), false, 'die');
      return noContent();
    },
    remove(call: HostCall) {
      setRunning(nameOf(call), false, 'die');
      containers.delete(nameOf(call));
      return noContent();
    },
  };
}

function statusHandler(containers: ReadonlyMap<string, Container>) {
  return () =>
    json({
      containers: [...containers].map(([name, { id, running }]) => ({
        name,
        role: roleOf(name),
        state: running ? 'running' : 'exited',
        containerId: id,
        memoryBytes: 3 * 1024 ** 3,
      })),
    });
}

function execHandlers(host: FakeHost) {
  return {
    exec(call: HostCall) {
      const name = nameOf(call);
      if (!host.isRunning(name)) return failure('launcher.container-not-running');
      const request = call.body as ExecRequest;
      host.execs.push(request);
      return execAnswer(host, name, request);
    },
    kill(call: HostCall) {
      host.kills.push((call.body as { signal: string }).signal);
      return noContent();
    },
  };
}

export function createFakeHost(): FakeHost {
  const containers = new Map<string, Container>();
  const events = eventStream();
  const handlers: Record<string, Handler> = { events: () => events.open() };
  const host: FakeHost = {
    ...{ execs: [], kills: [], setup: { global: 0, agent: 0 }, taubeConfigExit: 0 },
    ...{ onEnsure: undefined, failNext: {}, handlers, breakEvents: events.end },
    emit: (type, name) =>
      events.send({ type, name, role: roleOf(name), time: '2026-12-21T09:30:00.000Z' }),
    crashQuietly(name) {
      const container = containers.get(name);
      if (container !== undefined) container.running = false;
    },
    isRunning: (name) => containers.get(name)?.running === true,
  };
  const setRunning: HostState['setRunning'] = (name, running, type) => {
    const container = containers.get(name);
    if (container === undefined || container.running === running) return;
    container.running = running;
    host.emit(type, name);
  };
  Object.assign(handlers, lifecycleHandlers({ host, containers, setRunning }), execHandlers(host), {
    status: statusHandler(containers),
  });
  return host;
}
