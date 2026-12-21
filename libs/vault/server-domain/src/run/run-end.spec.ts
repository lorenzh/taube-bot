import { beforeEach, describe, expect, it } from 'bun:test';
import { AUDIT_EVENT_TYPE, type AuditEvent } from '@taube-bot/audit/contracts';
import {
  errorResponse,
  noContent,
  useFakeLauncher,
  type FakeCall,
} from '@taube-bot/platform/launcher-client/testing';
import { LAUNCHER_ERROR, NDJSON_CONTENT_TYPE } from '@taube-bot/platform/launcher-contracts';
import { VAULT_ERROR, type VaultRunFrame } from '@taube-bot/vault/contracts';
import { createTestVault, type TestVault } from '../testing';
import {
  CANARY,
  collect,
  createTestRunner,
  eventually,
  githubWithCanary,
  outputOf,
  requestOf,
  runInput,
  started,
} from '../testing/runner';

const EXEC_ID = 'agent-research.00000000-0000-4000-8000-000000000002';
const KILL_WAIT_MS = 1_000;

/** An exec that runs until the test or a kill ends it, like a long `gh` call. */
function runningExec() {
  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const send = (frame: unknown) =>
    controller?.enqueue(encoder.encode(`${JSON.stringify(frame)}\n`));
  const exec = () =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(opened) {
          controller = opened;
          send({ type: 'started', execId: EXEC_ID });
        },
      }),
      { headers: { 'Content-Type': NDJSON_CONTENT_TYPE } },
    );
  const exit = (exitCode: number) => {
    send({ type: 'exit', exitCode });
    controller?.close();
  };
  return { exec, send, exit };
}

let t: TestVault;

beforeEach(() => {
  t = createTestVault();
  githubWithCanary(t);
});

const runEvents = (): AuditEvent[] =>
  t.audit
    .list({ limit: 100 })
    .events.filter((event): event is AuditEvent => event.type.startsWith('run-'))
    .reverse();

const kills = (calls: readonly FakeCall[]) => calls.filter(({ operation }) => operation === 'kill');

describe('end of a vault run (spec §5.3)', () => {
  const startFake = useFakeLauncher();

  it('§5.3: at the time limit the launcher kills the program', async () => {
    const program = runningExec();
    const { client, fake } = startFake({
      exec: program.exec,
      kill: () => {
        program.exit(137);
        return noContent();
      },
    });
    const { runner } = createTestRunner(t, client, KILL_WAIT_MS);
    const input = runInput(['gh', 'run', 'watch'], { timeoutSeconds: 60 });
    const run = started(await runner.start(requestOf(input), new AbortController().signal));

    t.clock.advance(59_999);
    expect(kills(fake.calls)).toEqual([]);
    t.clock.advance(1);

    expect(await collect(run.frames)).toEqual([
      { type: 'exit', exitCode: 137, timedOut: true, outputTruncated: false },
    ]);
    expect(kills(fake.calls)[0]?.body).toEqual({ signal: 'KILL' });
    await run.done;
    expect(runEvents().at(-1)).toMatchObject({
      type: AUDIT_EVENT_TYPE.runFinished,
      payload: { exitCode: 137, durationMs: 60_000 },
    });
  });

  it('§5.3: when `vault run` goes away mid-way, the program is killed and the run is audited', async () => {
    const program = runningExec();
    const { client, fake } = startFake({
      exec: program.exec,
      kill: () => {
        program.exit(137);
        return noContent();
      },
    });
    const { runner, runtime } = createTestRunner(t, client, KILL_WAIT_MS);
    const agent = new AbortController();
    const run = started(await runner.start(requestOf(runInput(['gh'])), agent.signal));
    program.send({ type: 'output', stream: 'stdout', data: `half of it: ${CANARY.slice(0, 14)}` });
    await Bun.sleep(20);

    agent.abort();
    await run.done;

    const frames: VaultRunFrame[] = await collect(run.frames);
    expect(kills(fake.calls)).toHaveLength(1);
    expect(outputOf(frames)).toBe('half of it: ***');
    expect(runEvents().map(({ type }) => type)).toEqual([
      AUDIT_EVENT_TYPE.runStarted,
      AUDIT_EVENT_TYPE.runFinished,
    ]);
    expect(runtime).toEqual(['started:research', 'ended:research']);
  });

  it('§5.3: a stalled kill hits the client deadline before the exit wait', async () => {
    const program = runningExec();
    const response = Promise.withResolvers<Response>();
    const { client, fake } = startFake(
      { exec: program.exec, kill: () => response.promise },
      { clock: t.clock },
    );
    const { runner, logged } = createTestRunner(t, client, KILL_WAIT_MS);
    const agent = new AbortController();
    const run = started(await runner.start(requestOf(runInput(['gh'])), agent.signal));
    try {
      agent.abort();
      await eventually(() => kills(fake.calls).length === 1);
      t.clock.advance(30_000);
      await eventually(() => logged.some((line) => line.includes('launcher-client.timeout')));
      t.clock.advance(KILL_WAIT_MS);
      await run.done;
      expect(runEvents().at(-1)).toMatchObject({ payload: { exitCode: -1, durationMs: 31_000 } });
    } finally {
      response.resolve(noContent());
    }
  });

  it('§5.3: a refused kill ends the run after the wait, exit code unknown', async () => {
    const program = runningExec();
    const { client, fake } = startFake({
      exec: program.exec,
      kill: () => errorResponse(LAUNCHER_ERROR.dockerFailed, 502),
    });
    const { runner } = createTestRunner(t, client, KILL_WAIT_MS);
    const agent = new AbortController();
    const run = started(await runner.start(requestOf(runInput(['gh'])), agent.signal));

    agent.abort();
    await eventually(() => kills(fake.calls).length === 1);
    await Bun.sleep(10);
    t.clock.advance(KILL_WAIT_MS);
    await run.done;

    expect(await collect(run.frames)).toEqual([{ type: 'error', code: VAULT_ERROR.runFailed }]);
    expect(runEvents().at(-1)).toMatchObject({ payload: { exitCode: -1 } });
  });

  it('§5.3: the container dying mid-way ends the run with a failure', async () => {
    const program = runningExec();
    const { client } = startFake({ exec: program.exec });
    const { runner } = createTestRunner(t, client, KILL_WAIT_MS);
    const run = started(
      await runner.start(requestOf(runInput(['gh'])), new AbortController().signal),
    );

    program.send({ type: 'error', code: LAUNCHER_ERROR.dockerFailed });
    await run.done;

    expect(await collect(run.frames)).toEqual([{ type: 'error', code: VAULT_ERROR.runFailed }]);
  });

  it('§6: a failed finish write closes the stream and leaves the run recoverable', async () => {
    const program = runningExec();
    const { client } = startFake({ exec: program.exec });
    const { runner, logged } = createTestRunner(t, client);
    const run = started(
      await runner.start(requestOf(runInput(['gh'])), new AbortController().signal),
    );
    t.db.run('PRAGMA query_only = ON');
    program.exit(0);
    await run.done;
    expect(await collect(run.frames)).toEqual([{ type: 'error', code: VAULT_ERROR.runFailed }]);
    expect(logged.join(' ')).toContain('vault run not audited as finished');
    t.db.run('PRAGMA query_only = OFF');
    expect(t.audit.markInterruptedRuns()).toHaveLength(1);
    expect(t.audit.markInterruptedRuns()).toHaveLength(0);
  });

  it('§6: a run cut off by a server stop is "interrupted" at the next start', async () => {
    const program = runningExec();
    const { client } = startFake({ exec: program.exec });
    const { runner } = createTestRunner(t, client, KILL_WAIT_MS);
    started(await runner.start(requestOf(runInput(['gh'])), new AbortController().signal));

    // The server process ends here; the next one marks open runs at its start.
    const marked = t.audit.markInterruptedRuns();

    const [start] = runEvents();
    expect(marked).toMatchObject([
      {
        type: AUDIT_EVENT_TYPE.runInterrupted,
        payload: { runId: (start?.payload as { runId: string }).runId },
      },
    ]);
  });

  it('§5.3: output over 1 MB is cut, the program still runs to its exit code', async () => {
    const program = runningExec();
    const { client } = startFake({ exec: program.exec });
    const { runner } = createTestRunner(t, client, KILL_WAIT_MS);
    const run = started(
      await runner.start(requestOf(runInput(['gh'])), new AbortController().signal),
    );
    const chunk = 'x'.repeat(64 * 1024);

    for (let index = 0; index < 20; index += 1) {
      program.send({ type: 'output', stream: 'stdout', data: chunk });
    }
    program.exit(0);
    const frames = await collect(run.frames);
    await run.done;

    expect(Buffer.byteLength(outputOf(frames))).toBe(1024 * 1024);
    expect(frames.at(-1)).toEqual({
      type: 'exit',
      exitCode: 0,
      timedOut: false,
      outputTruncated: true,
    });
    expect(runEvents().at(-1)).toMatchObject({ payload: { outputTruncated: true } });
  });
});
