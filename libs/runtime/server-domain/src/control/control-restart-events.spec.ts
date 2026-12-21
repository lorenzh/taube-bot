import { describe, expect, it } from 'bun:test';
import { useFakeLauncher } from '@taube-bot/platform/launcher-client/testing';
import { STOP_ATTEMPTS } from './control.constants';
import { pause } from './launcher-events';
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
  useRestartTest,
} from './restart-test-setup';

const r = useRestartTest(useFakeLauncher());

describe('restart reconcile: events while the launcher is asked (spec §2.4)', () => {
  it('§2.4: a dead container whose agent got a message meanwhile ends in error', async () => {
    const mira = await ready();
    r.host.crashQuietly('agent-mira');
    r.statusRefusals = 1;
    const reconciled = reopen();
    await waitFor(() => count('status') === 1, 'first status');

    queueMessage(mira);
    expect(state(mira)).toBe('working');
    await advanceUntil(() => count('status') === 2);
    await reconciled;

    expect(r.test.control.status(mira)).toMatchObject({
      state: 'error',
      cause: 'container-exited',
    });
  });

  it('§2.4: a removed container whose agent got a message meanwhile starts anew', async () => {
    const mira = await ready();
    r.test.control.close();
    expect((await r.client.remove(MIRA_CONTAINER)).ok).toBe(true);
    r.statusRefusals = 1;
    const reconciled = reopen();
    await waitFor(() => count('status') === 1, 'first status');

    queueMessage(mira);
    await advanceUntil(() => count('status') === 2);
    await reconciled;

    await waitFor(() => state(mira) === 'working' && r.host.isRunning('agent-mira'), 'restarted');
    expect(count('ensure')).toBe(2);
  });

  it('§2.1: a start before the launcher answers stops a leftover container first', async () => {
    const mira = await ready();
    r.host.stopFailures = STOP_ATTEMPTS;
    r.clock.advance(20 * MINUTE);
    await waitFor(() => count('stop') === STOP_ATTEMPTS, 'stop attempts');
    r.statusHangs = true;
    void reopen();
    await waitFor(() => count('status') === 1, 'first status');

    queueMessage(mira);

    await waitFor(() => state(mira) === 'working', 'working again');
    expect(count('stop')).toBe(STOP_ATTEMPTS + 1);
    r.host.crashQuietly('agent-mira');
    r.host.emit('die', 'agent-mira');
    await waitFor(() => state(mira) === 'error', 'error');
  });

  it("§2.4: another running container under the agent's name is stopped", async () => {
    const mira = await ready();
    r.test.control.close();
    expect((await r.client.remove(MIRA_CONTAINER)).ok).toBe(true);
    expect((await r.client.ensure(MIRA_CONTAINER, ENSURE)).ok).toBe(true);
    expect((await r.client.start(MIRA_CONTAINER)).ok).toBe(true);

    await reopen();

    expect(state(mira)).toBe('stopped');
    await waitFor(() => !r.host.isRunning('agent-mira'), 'stopped');
  });

  it('§2.4: a launcher status that hangs ends with close', async () => {
    const mira = await ready();
    r.statusHangs = true;
    const reconciled = reopen();
    await waitFor(() => count('status') === 1, 'first status');

    r.test.control.close();
    await reconciled;

    expect(state(mira)).toBe('ready');
  });
});

describe('closing the control', () => {
  it('§2.1: close cancels the idle timer: nothing stops on the same clock', async () => {
    await ready();
    r.test.control.close();

    r.clock.advance(60 * MINUTE);
    await settle();

    expect(count('stop')).toBe(0);
  });

  it('§2.2: a pause removes its abort listener once it is over', async () => {
    const controller = new AbortController();
    const listeners = new Set<unknown>();
    const { signal } = controller;
    const add = signal.addEventListener.bind(signal);
    const remove = signal.removeEventListener.bind(signal);
    signal.addEventListener = ((type: string, listener: () => void, options?: unknown) => {
      listeners.add(listener);
      add(type, listener, options as AddEventListenerOptions);
    }) as typeof signal.addEventListener;
    signal.removeEventListener = ((type: string, listener: () => void) => {
      listeners.delete(listener);
      remove(type, listener);
    }) as typeof signal.removeEventListener;

    const paused = pause(r.clock, 1_000, signal);
    expect(listeners.size).toBe(1);
    r.clock.advance(1_000);
    await paused;

    expect(listeners.size).toBe(0);
  });
});
