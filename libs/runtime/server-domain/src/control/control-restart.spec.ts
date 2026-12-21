import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import { useFakeLauncher, type FakeLauncher } from '@taube-bot/platform/launcher-client/testing';
import { ContainerName } from '@taube-bot/platform/launcher-contracts';
import { createManualClock, type ManualClock } from '@taube-bot/platform/server-kit';
import { createRuntimeRepository } from '@taube-bot/runtime/server-data';
import { TaubeSessionId, type AgentId } from '@taube-bot/shared/contracts';
import { STOP_ATTEMPTS } from './control.constants';
import { createFakeHost, type FakeHost, type HostCall } from './control-test-host';
import {
  createControlTest,
  createTestClock,
  MINUTE,
  removeControlTest,
  restartControlTest,
  settle,
  waitFor,
  type ControlTest,
} from './control-test-setup';

const startFake = useFakeLauncher();
const MIRA_CONTAINER = ContainerName.parse('agent-mira');
const ENSURE = {
  role: 'agent',
  limits: { memoryBytes: 3 * 1024 ** 3, cpus: 2 },
  timezone: 'UTC',
} as const;
let host: FakeHost;
let clock: ManualClock;
let fake: FakeLauncher;
let client: LauncherClient;
let test: ControlTest;
let statusRefusals: number;

beforeEach(() => {
  host = createFakeHost();
  clock = createTestClock();
  statusRefusals = 0;
  const answerStatus = host.handlers['status'];
  // The launcher's `status` fails while `statusRefusals` is above zero.
  const status = (call: HostCall) =>
    statusRefusals-- > 0 || answerStatus === undefined
      ? Response.json({ code: 'launcher.docker-failed' }, { status: 500 })
      : answerStatus(call);
  const setup = startFake({ ...host.handlers, status });
  ({ fake, client } = setup);
  test = createControlTest(client, clock);
  test.control.listen();
});

afterEach(() => removeControlTest(test));

function queueMessage(agentId: AgentId) {
  const entry = test.queue.enqueue({ agentId, kind: 'message', content: 'synthetic message' });
  if (!entry.ok) throw new Error(entry.code);
  test.control.dispatch(agentId, { type: 'entryQueued', kind: 'message' });
  return entry.value;
}

const state = (agentId: AgentId) => test.control.status(agentId).state;
const count = (operation: string) =>
  fake.calls.filter((call) => call.operation === operation).length;
const storedRow = (agentId: AgentId) => createRuntimeRepository(test.db).find(agentId);

async function working(name = 'Mira'): Promise<AgentId> {
  const agentId = test.createAgent(name);
  queueMessage(agentId);
  await waitFor(() => state(agentId) === 'working', `${name} working`);
  return agentId;
}

/** A turn ran and ended: its entry is done and the queue is empty. */
async function ready(name = 'Mira'): Promise<AgentId> {
  const agentId = await working(name);
  const entry = test.queue.claimNext(agentId, { containerRunning: true });
  test.queue.markDone(entry?.requestId ?? ('' as never));
  test.control.dispatch(agentId, { type: 'turnEnded', nextEntry: null });
  return agentId;
}

/** Moves the clock on in steps of 1 s until `check` holds: a timer may be set only later. */
function advanceUntil(check: () => boolean): Promise<void> {
  return waitFor(() => {
    if (check()) return true;
    clock.advance(1_000);
    return false;
  }, 'clock condition');
}

/**
 * The server process ends and a new one starts on the same data, with a clock of its own
 * that goes on from the old one: the old process's timers are gone.
 */
function reopen(): Promise<void> {
  clock = createManualClock(clock.now());
  test = restartControlTest(test, client, clock);
  test.control.listen();
  return test.control.reconcile();
}

const restart = reopen;

describe('restart reconcile: launcher status (spec §2.4 step 1)', () => {
  it('§2.4: a working agent whose container runs stays working, and its die still ends it', async () => {
    const mira = await working();
    const before = test.control.status(mira);

    await restart();
    expect(test.control.status(mira)).toEqual(before);

    host.crashQuietly('agent-mira');
    host.emit('die', 'agent-mira');
    await waitFor(() => state(mira) === 'error', 'error');
    expect(test.control.status(mira)).toMatchObject({ cause: 'container-exited', during: 'run' });
    expect(test.forwarded).toContain('mira:abortRunningTurn');
  });

  it('§2.4: a restored agent whose container was removed counts as stopped', async () => {
    const mira = await ready();
    // The server is down; the old process hears nothing of the removal.
    test.control.close();
    expect((await client.remove(MIRA_CONTAINER)).ok).toBe(true);

    await restart();

    expect(state(mira)).toBe('stopped');
    expect(storedRow(mira)).toMatchObject({ status: { state: 'stopped' }, tokenHash: null });
    expect(count('stop')).toBe(0);
  });

  it('§2.4: sub-agents of a removed container are aborted without feedback', async () => {
    const mira = await ready();
    const subagent = TaubeSessionId.parse('sub-1');
    test.control.dispatch(mira, { type: 'subagentStarted', subagent });
    test.control.close();
    expect((await client.remove(MIRA_CONTAINER)).ok).toBe(true);

    await restart();
    await waitFor(() => test.forwarded.length > 0, 'forwarded effect');

    expect(test.forwardedEffects).toEqual([
      { agentId: mira, effect: { type: 'abortSubagents', subagents: [subagent] } },
    ]);
  });

  it('§2.4: a container that ended while the server was down puts the agent in error', async () => {
    const mira = await ready();
    host.crashQuietly('agent-mira');

    await restart();

    expect(test.control.status(mira)).toMatchObject({
      state: 'error',
      cause: 'container-exited',
      nextAttempt: null,
    });
    expect(storedRow(mira)?.tokenHash).toBeNull();
  });

  it('§2.4: a start the server ran when it stopped ends; the waiting message starts anew', async () => {
    const mira = test.createAgent('Mira');
    test.queue.enqueue({ agentId: mira, kind: 'message', content: 'synthetic message' });
    // The server stopped during the global setup of start 4; the container runs.
    const repository = createRuntimeRepository(test.db);
    const setup = { state: 'starting', phase: 'setup-global', attempt: 0, startId: 4 } as const;
    repository.saveStatus(mira, setup, clock.now().toISOString());
    const ensured = await client.ensure(MIRA_CONTAINER, ENSURE);
    if (!ensured.ok) throw new Error(ensured.code);
    repository.saveStart(mira, 4, ensured.value.containerId);
    await client.start(MIRA_CONTAINER);

    await restart();

    await waitFor(() => state(mira) === 'working', 'working again');
    const lifecycle = fake.calls.map(({ operation }) => operation).filter((op) => op !== 'exec');
    expect(lifecycle.slice(-4)).toEqual(['status', 'stop', 'ensure', 'start']);
    expect(test.control.status(mira)).toMatchObject({ startId: 5 });
  });

  it('§2.1: a container whose stop failed before the restart is stopped by the reconcile', async () => {
    const mira = await ready();
    host.stopFailures = STOP_ATTEMPTS;
    clock.advance(20 * MINUTE);
    await waitFor(() => count('stop') === STOP_ATTEMPTS, 'stop attempts');
    await settle();
    expect(host.isRunning('agent-mira')).toBe(true);

    await restart();

    await waitFor(() => !host.isRunning('agent-mira'), 'stopped');
    expect(state(mira)).toBe('stopped');
  });

  it('§2.1: when that stop fails again, the next start stops the container first', async () => {
    const mira = await ready();
    host.stopFailures = STOP_ATTEMPTS;
    clock.advance(20 * MINUTE);
    await waitFor(() => count('stop') === STOP_ATTEMPTS, 'stop attempts');
    host.stopFailures = STOP_ATTEMPTS;

    await restart();
    await waitFor(() => count('stop') === 2 * STOP_ATTEMPTS, 'stop attempts after the restart');
    queueMessage(mira);

    await waitFor(() => state(mira) === 'working', 'working again');
    expect(count('stop')).toBe(2 * STOP_ATTEMPTS + 1);
    host.crashQuietly('agent-mira');
    host.emit('die', 'agent-mira');
    await waitFor(() => state(mira) === 'error', 'error');
  });

  it('§2.4: the next start after a restart gets a start ID above the stored one', async () => {
    const mira = await ready();
    clock.advance(20 * MINUTE);
    await waitFor(() => !host.isRunning('agent-mira'), 'stop');
    const stopped = storedRow(mira)?.startId ?? 0;

    await restart();
    queueMessage(mira);

    await waitFor(() => state(mira) === 'working', 'working again');
    expect(test.control.status(mira)).toMatchObject({ startId: stopped + 1 });
  });

  it('§2.4: a launcher that does not answer yet is asked again after a pause', async () => {
    const mira = await ready();
    host.crashQuietly('agent-mira');
    statusRefusals = 1;

    const reconciled = reopen();
    await waitFor(() => count('status') === 1, 'first status');
    await settle();
    expect(state(mira)).toBe('ready');
    await advanceUntil(() => count('status') === 2);
    await reconciled;

    expect(state(mira)).toBe('error');
  });

  it('§2.3: a message that comes while the launcher is asked is not run twice', async () => {
    const mira = await ready();
    statusRefusals = 1;
    const reconciled = reopen();
    await waitFor(() => count('status') === 1, 'first status');

    queueMessage(mira);
    await advanceUntil(() => count('status') === 2);
    await reconciled;
    await waitFor(() => test.forwarded.length > 0, 'forwarded effect');
    await settle();

    expect(state(mira)).toBe('working');
    expect(test.forwarded).toEqual(['mira:runNextTurn']);
  });

  it('§2.4: closing the server ends the wait for the launcher', async () => {
    const mira = await ready();
    statusRefusals = Number.POSITIVE_INFINITY;

    const reconciled = reopen();
    await waitFor(() => count('status') === 1, 'first status');
    test.control.close();
    await reconciled;

    expect(state(mira)).toBe('ready');
  });
});

describe('restart reconcile: queue and idle timer (spec §2.4 step 5)', () => {
  it('§2.4: a ready agent stops 20 min after its stored last activity', async () => {
    const mira = await ready();
    clock.advance(15 * MINUTE);

    await restart();
    clock.advance(5 * MINUTE - 1);
    await settle();
    expect(state(mira)).toBe('ready');

    clock.advance(1);
    await waitFor(() => !host.isRunning('agent-mira'), 'idle stop');
    expect(state(mira)).toBe('stopped');
  });

  it('§2.4: a working agent whose turn was never claimed goes on with its queue', async () => {
    const mira = await working();
    // The server stopped after `runNextTurn` and before the chat claimed the entry.
    const waiting = test.queue.listWaiting(mira);
    expect(waiting).toHaveLength(1);
    test.forwardedEffects.length = 0;

    await restart();

    expect(state(mira)).toBe('working');
    await waitFor(() => test.forwarded.length > 0, 'forwarded effect');
    expect(test.forwarded).toEqual(['mira:runNextTurn']);
  });

  it('§2.4: a working agent with a sent entry is left to the chat reconcile', async () => {
    const mira = await working();
    expect(test.queue.claimNext(mira, { containerRunning: true })).toBeDefined();

    await restart();

    expect(state(mira)).toBe('working');
    expect(test.forwarded).toEqual([]);
  });

  it('§2.4: a working agent whose turn ended unseen and whose queue is empty becomes ready', async () => {
    const mira = await working();
    const [entry] = test.queue.listWaiting(mira);
    test.queue.discard(entry?.requestId ?? ('' as never));

    await restart();

    expect(state(mira)).toBe('ready');
  });

  it('§2.2: a start error with a retry pending retries at once after the restart', async () => {
    const mira = test.createAgent('Mira');
    host.setup.global = 1;
    queueMessage(mira);
    await waitFor(() => state(mira) === 'error', 'error');
    expect(test.control.status(mira)).toMatchObject({ nextAttempt: 1 });
    host.setup.global = 0;

    await restart();

    await waitFor(() => state(mira) === 'working', 'working after the retry');
    expect(test.control.status(mira)).toMatchObject({ state: 'working' });
  });

  it('§2.2: a start error without retries left stays error after the restart', async () => {
    const mira = test.createAgent('Mira');
    createRuntimeRepository(test.db).saveStatus(
      mira,
      { state: 'error', cause: 'setup-global', during: 'start', nextAttempt: null },
      clock.now().toISOString(),
    );
    test.queue.enqueue({ agentId: mira, kind: 'message', content: 'synthetic message' });

    await restart();
    await settle();

    expect(state(mira)).toBe('error');
    expect(count('ensure')).toBe(0);
  });

  it('§2.4: running vault calls ended with the server process', async () => {
    const mira = await ready();
    test.control.dispatch(mira, { type: 'vaultRunStarted' });

    await restart();

    expect(test.control.status(mira)).toMatchObject({ state: 'ready', vaultRuns: 0 });
  });
});
