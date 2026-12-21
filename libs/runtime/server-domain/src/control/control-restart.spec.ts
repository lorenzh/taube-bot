import { describe, expect, it } from 'bun:test';
import { useFakeLauncher } from '@taube-bot/platform/launcher-client/testing';
import { createRuntimeRepository } from '@taube-bot/runtime/server-data';
import { TaubeSessionId } from '@taube-bot/shared/contracts';
import { STOP_ATTEMPTS } from './control.constants';
import { MINUTE, settle, waitFor } from './control-test-setup';
import {
  advanceUntil,
  count,
  ENSURE,
  MIRA_CONTAINER,
  queueMessage,
  ready,
  reopen,
  state,
  storedRow,
  useRestartTest,
  working,
} from './restart-test-setup';

const r = useRestartTest(useFakeLauncher());

describe('restart reconcile: launcher status (spec §2.4 step 1)', () => {
  it('§2.4: a working agent whose container runs stays working, and its die still ends it', async () => {
    const mira = await working();
    const before = r.test.control.status(mira);

    await reopen();
    expect(r.test.control.status(mira)).toEqual(before);

    r.host.crashQuietly('agent-mira');
    r.host.emit('die', 'agent-mira');
    await waitFor(() => state(mira) === 'error', 'error');
    expect(r.test.control.status(mira)).toMatchObject({ cause: 'container-exited', during: 'run' });
    expect(r.test.forwarded).toContain('mira:abortRunningTurn');
  });

  it('§2.4: a restored agent whose container was removed counts as stopped', async () => {
    const mira = await ready();
    // The server is down; the old process hears nothing of the removal.
    r.test.control.close();
    expect((await r.client.remove(MIRA_CONTAINER)).ok).toBe(true);

    await reopen();

    expect(state(mira)).toBe('stopped');
    expect(storedRow(mira)).toMatchObject({ status: { state: 'stopped' }, tokenHash: null });
    expect(count('stop')).toBe(0);
  });

  it('§2.4: sub-agents of a removed container are aborted without feedback', async () => {
    const mira = await ready();
    const subagent = TaubeSessionId.parse('sub-1');
    r.test.control.dispatch(mira, { type: 'subagentStarted', subagent });
    r.test.control.close();
    expect((await r.client.remove(MIRA_CONTAINER)).ok).toBe(true);

    await reopen();
    await waitFor(() => r.test.forwarded.length > 0, 'forwarded effect');

    expect(r.test.forwardedEffects).toEqual([
      { agentId: mira, effect: { type: 'abortSubagents', subagents: [subagent] } },
    ]);
  });

  it('§2.4: a container that ended while the server was down puts the agent in error', async () => {
    const mira = await ready();
    r.host.crashQuietly('agent-mira');

    await reopen();

    expect(r.test.control.status(mira)).toMatchObject({
      state: 'error',
      cause: 'container-exited',
      nextAttempt: null,
    });
    expect(storedRow(mira)?.tokenHash).toBeNull();
  });

  it('§2.4: a start the server ran when it stopped ends; the waiting message starts anew', async () => {
    const mira = r.test.createAgent('Mira');
    r.test.queue.enqueue({ agentId: mira, kind: 'message', content: 'synthetic message' });
    // The server stopped during the global setup of start 4; the container runs.
    const repository = createRuntimeRepository(r.test.db);
    const setup = { state: 'starting', phase: 'setup-global', attempt: 0, startId: 4 } as const;
    repository.saveStatus(mira, setup, r.clock.now().toISOString());
    const ensured = await r.client.ensure(MIRA_CONTAINER, ENSURE);
    if (!ensured.ok) throw new Error(ensured.code);
    repository.saveStart(mira, 4, ensured.value.containerId);
    await r.client.start(MIRA_CONTAINER);

    await reopen();

    await waitFor(() => state(mira) === 'working', 'working again');
    const lifecycle = r.fake.calls.map(({ operation }) => operation).filter((op) => op !== 'exec');
    expect(lifecycle.slice(-4)).toEqual(['status', 'stop', 'ensure', 'start']);
    expect(r.test.control.status(mira)).toMatchObject({ startId: 5 });
  });

  it('§2.1: a container whose stop failed before the restart is stopped by the reconcile', async () => {
    const mira = await ready();
    r.host.stopFailures = STOP_ATTEMPTS;
    r.clock.advance(20 * MINUTE);
    await waitFor(() => count('stop') === STOP_ATTEMPTS, 'stop attempts');
    await settle();
    expect(r.host.isRunning('agent-mira')).toBe(true);

    await reopen();

    await waitFor(() => !r.host.isRunning('agent-mira'), 'stopped');
    expect(state(mira)).toBe('stopped');
  });

  it('§2.1: when that stop fails again, the next start stops the container first', async () => {
    const mira = await ready();
    r.host.stopFailures = STOP_ATTEMPTS;
    r.clock.advance(20 * MINUTE);
    await waitFor(() => count('stop') === STOP_ATTEMPTS, 'stop attempts');
    r.host.stopFailures = STOP_ATTEMPTS;

    await reopen();
    await waitFor(() => count('stop') === 2 * STOP_ATTEMPTS, 'stop attempts after the restart');
    queueMessage(mira);

    await waitFor(() => state(mira) === 'working', 'working again');
    expect(count('stop')).toBe(2 * STOP_ATTEMPTS + 1);
    r.host.crashQuietly('agent-mira');
    r.host.emit('die', 'agent-mira');
    await waitFor(() => state(mira) === 'error', 'error');
  });

  it('§2.4: the next start after a restart gets a start ID above the stored one', async () => {
    const mira = await ready();
    r.clock.advance(20 * MINUTE);
    await waitFor(() => !r.host.isRunning('agent-mira'), 'stop');
    const stopped = storedRow(mira)?.startId ?? 0;

    await reopen();
    queueMessage(mira);

    await waitFor(() => state(mira) === 'working', 'working again');
    expect(r.test.control.status(mira)).toMatchObject({ startId: stopped + 1 });
  });

  it('§2.4: a launcher that does not answer yet is asked again after a pause', async () => {
    const mira = await ready();
    r.host.crashQuietly('agent-mira');
    r.statusRefusals = 1;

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
    r.statusRefusals = 1;
    const reconciled = reopen();
    await waitFor(() => count('status') === 1, 'first status');

    queueMessage(mira);
    await advanceUntil(() => count('status') === 2);
    await reconciled;
    await waitFor(() => r.test.forwarded.length > 0, 'forwarded effect');
    await settle();

    expect(state(mira)).toBe('working');
    expect(r.test.forwarded).toEqual(['mira:runNextTurn']);
  });

  it('§2.4: closing the server ends the wait for the launcher', async () => {
    const mira = await ready();
    r.statusRefusals = Number.POSITIVE_INFINITY;

    const reconciled = reopen();
    await waitFor(() => count('status') === 1, 'first status');
    r.test.control.close();
    await reconciled;

    expect(state(mira)).toBe('ready');
  });
});

describe('restart reconcile: queue and idle timer (spec §2.4 step 5)', () => {
  it('§2.4: a ready agent stops 20 min after its stored last activity', async () => {
    const mira = await ready();
    r.clock.advance(15 * MINUTE);

    await reopen();
    r.clock.advance(5 * MINUTE - 1);
    await settle();
    expect(state(mira)).toBe('ready');

    r.clock.advance(1);
    await waitFor(() => !r.host.isRunning('agent-mira'), 'idle stop');
    expect(state(mira)).toBe('stopped');
  });

  it('§2.4: a working agent whose turn was never claimed goes on with its queue', async () => {
    const mira = await working();
    // The server stopped after `runNextTurn` and before the chat claimed the entry.
    const waiting = r.test.queue.listWaiting(mira);
    expect(waiting).toHaveLength(1);
    r.test.forwardedEffects.length = 0;

    await reopen();

    expect(state(mira)).toBe('working');
    await waitFor(() => r.test.forwarded.length > 0, 'forwarded effect');
    expect(r.test.forwarded).toEqual(['mira:runNextTurn']);
  });

  it('§2.4: a working agent with a sent entry is left to the chat reconcile', async () => {
    const mira = await working();
    expect(r.test.queue.claimNext(mira, { containerRunning: true })).toBeDefined();

    await reopen();

    expect(state(mira)).toBe('working');
    expect(r.test.forwarded).toEqual([]);
  });

  it('§2.4: a working agent whose turn ended unseen and whose queue is empty becomes ready', async () => {
    const mira = await working();
    const [entry] = r.test.queue.listWaiting(mira);
    r.test.queue.discard(entry?.requestId ?? ('' as never));

    await reopen();

    expect(state(mira)).toBe('ready');
  });

  it('§2.2: a start error with a retry pending retries at once after the restart', async () => {
    const mira = r.test.createAgent('Mira');
    r.host.setup.global = 1;
    queueMessage(mira);
    await waitFor(() => state(mira) === 'error', 'error');
    expect(r.test.control.status(mira)).toMatchObject({ nextAttempt: 1 });
    r.host.setup.global = 0;

    await reopen();

    await waitFor(() => state(mira) === 'working', 'working after the retry');
    expect(r.test.control.status(mira)).toMatchObject({ state: 'working' });
  });

  it('§2.2: a start error without retries left stays error after the restart', async () => {
    const mira = r.test.createAgent('Mira');
    createRuntimeRepository(r.test.db).saveStatus(
      mira,
      { state: 'error', cause: 'setup-global', during: 'start', nextAttempt: null },
      r.clock.now().toISOString(),
    );
    r.test.queue.enqueue({ agentId: mira, kind: 'message', content: 'synthetic message' });

    await reopen();
    await settle();

    expect(state(mira)).toBe('error');
    expect(count('ensure')).toBe(0);
  });

  it('§2.4: running vault calls ended with the server process', async () => {
    const mira = await ready();
    r.test.control.dispatch(mira, { type: 'vaultRunStarted' });

    await reopen();

    expect(r.test.control.status(mira)).toMatchObject({ state: 'ready', vaultRuns: 0 });
  });
});
