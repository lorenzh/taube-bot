import {
  AGENT_API_PATH,
  LiveAck,
  LIVE_TEXT_MAX,
  isLiveLine,
  type LiveOutput,
} from '@taube-bot/agent-api/contracts';
import { createApiClient } from '../api-client';
import { WHO, type StreamCommand } from '../command';
import type { Io } from '../io';
import { readCapped } from '../read-capped';

const programs = {
  test: ['bun', 'run', 'test'],
  check: ['bun', 'run', 'check'],
  build: ['bun', 'run', 'build'],
  status: ['git', 'status'],
  pwd: ['pwd'],
} as const;
type Label = keyof typeof programs;
const labels = Object.keys(programs) as Label[];
const maxBatches = 64;
const maxMs = 5 * 60 * 1000;
const maxLine = 512;
type Send = (action: LiveOutput['action'], text: string) => Promise<boolean>;

function sender(io: Io, signal: AbortSignal): Send {
  const api = createApiClient(io);
  const runId = crypto.randomUUID();
  return async (action, text) => {
    const call = {
      method: 'POST',
      path: AGENT_API_PATH.live,
      body: { runId, action, text },
    } as const;
    const timeout = AbortSignal.timeout(3000);
    const result = await api.open(
      call,
      action === 'end' ? timeout : AbortSignal.any([signal, timeout]),
    );
    if (!result.ok) return false;
    try {
      const answer = await readCapped(result.value, 128);
      return LiveAck.parse(JSON.parse(answer ?? '')).accepted;
    } catch {
      return false;
    }
  };
}

// A line may span chunks. Discard overlong lines through the next newline.
function collect() {
  let pending = '';
  return (chunk: string) => {
    const lines = (pending + chunk).split('\n');
    pending = (lines.pop() ?? '').slice(0, maxLine + 1);
    const batches: string[] = [];
    let batch = '';
    for (const raw of lines) {
      if (raw.length > maxLine) continue;
      const line = raw.trim();
      if (!isLiveLine(line)) continue;
      if (batch.length + line.length + 1 > LIVE_TEXT_MAX) {
        batches.push(batch);
        batch = '';
      }
      batch += line + '\n';
    }
    if (batch) batches.push(batch);
    return batches;
  };
}

async function forward(
  stream: ReadableStream<Uint8Array>,
  publish: (text: string) => Promise<void>,
) {
  const read = collect();
  const decoder = new TextDecoder();
  for await (const chunk of stream) {
    for (const batch of read(decoder.decode(chunk, { stream: true }))) await publish(batch);
  }
  for (const batch of read(decoder.decode() + '\n')) await publish(batch);
}

function launch(io: Io, label: Label) {
  const [name, ...args] = programs[label];
  const runtime = process.execPath.endsWith('/bun') ? process.execPath : '/usr/local/bin/bun';
  const executable = name === 'bun' ? runtime : '/usr/bin/' + name;
  return Bun.spawn([executable, ...args], {
    cwd: io.cwd(),
    detached: true,
    env: {
      PATH: '/usr/local/bin:/usr/bin:/bin',
      LANG: 'C',
      NO_COLOR: '1',
      CI: '1',
      GIT_TERMINAL_PROMPT: '0',
    },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
}

function terminate(pid: number) {
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    // The entire group has already exited.
  }
}

async function execute(io: Io, label: Label, send: Send, controller: AbortController) {
  const child = launch(io, label);
  const kill = () => terminate(child.pid);
  controller.signal.addEventListener('abort', kill, { once: true });
  let batches = 0;
  const publish = async (text: string) => {
    if (controller.signal.aborted) return;
    if (++batches > maxBatches || !(await send('output', text))) {
      controller.abort();
      return;
    }
    io.write('stdout', text);
  };
  try {
    const [exit] = await Promise.all([
      child.exited,
      forward(child.stdout, publish),
      forward(child.stderr, publish),
    ]);
    return controller.signal.aborted ? 130 : exit;
  } finally {
    controller.signal.removeEventListener('abort', kill);
    kill();
  }
}

async function runLive(io: Io, label: Label) {
  const controller = new AbortController();
  const interrupt = () => controller.abort();
  const stop = io.onInterrupt(interrupt);
  const timer = setTimeout(interrupt, maxMs);
  const send = sender(io, controller.signal);
  let started = false;
  let code = 1;
  try {
    started = await send('start', label);
    if (started && !controller.signal.aborted) code = await execute(io, label, send, controller);
    else io.write('stderr', 'Live verification unavailable. Open Activity before running.\n');
  } catch {
    io.write('stderr', 'Live verification failed.\n');
  } finally {
    clearTimeout(timer);
    stop();
    if (started) await send('end', 'exit ' + code);
  }
  return code;
}

export const liveCommand: StreamCommand = {
  path: ['live', 'run'],
  kind: 'stream',
  who: WHO.everyAgent,
  spec: { positionals: ['--', 'CHECK'], options: [] },
  summary: 'Share recognized verification summaries with the owner watching Activity.',
  outputNote: [
    'Allowed checks: bun run test, bun run check, bun run build, git status, pwd.',
    'Use only trusted scripts. Output is filtered. Stops after five minutes.',
  ],
  async stream(rest, io) {
    const label = labels.find(
      (key) =>
        rest.length === programs[key].length + 1 &&
        programs[key].every((word, i) => word === rest[i + 1]),
    );
    if (rest[0] !== '--' || !label) {
      io.write('stderr', 'Unsupported verification. Run ta live run --help.\n');
      return 2;
    }
    return runLive(io, label);
  },
};
