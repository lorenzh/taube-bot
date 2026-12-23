import { afterEach, beforeEach, expect, it } from 'bun:test';
import { useFakeLauncher, type FakeLauncher } from '@taube-bot/platform/launcher-client/testing';
import { type AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { STOP_ATTEMPTS } from './control.constants';
import { createFakeHost, type FakeHost } from './control-test-host';
import {
  createControlTest,
  createTestClock,
  removeControlTest,
  waitFor,
  type ControlTest,
} from './control-test-setup';

const fakeLauncher = useFakeLauncher();
let test: ControlTest;
let host: FakeHost;
let fake: FakeLauncher;
let id: AgentId;
const count = (op: string) => fake.calls.filter((c) => c.operation === op).length;
const start = () => test.control.dispatch(id, { type: 'liveRequested' });
const state = () => test.control.status(id).state;
const stop = (startId = 1) => test.control.stopIdle(id, startId);

beforeEach(() => {
  host = createFakeHost();
  const setup = fakeLauncher(host.handlers);
  fake = setup.fake;
  test = createControlTest(setup.client, createTestClock());
  id = test.createAgent('Mira');
});
afterEach(() => removeControlTest(test));

async function ready() {
  start();
  await waitFor(() => state() === 'ready');
}

it('waits for the launcher, even with live activity, and never removes or double stops', async () => {
  await ready();
  host.stopDelayMs = 50;
  start();
  const removed = count('remove');
  const first = stop();
  expect(state()).toBe('stopped');
  expect(test.control.stopState(id)).toBe('pending');
  expect(await stop()).toBe('changed');
  expect(await first).toBe('stopped');
  expect(test.control.stopState(id)).toBeUndefined();
  expect(host.isRunning('agent-mira')).toBeFalse();
  expect(count('stop')).toBe(1);
  expect(count('remove')).toBe(removed);
});

it('refuses to stop while starting or working, with a child agent or during a vault run', async () => {
  start();
  expect(await stop()).toBe('busy');
  await waitFor(() => state() === 'ready');
  test.control.dispatch(id, { type: 'vaultRunStarted' });
  expect(await stop()).toBe('busy');
  test.control.dispatch(id, { type: 'vaultRunEnded' });
  const subagent = TaubeSessionId.parse('sub-1');
  test.control.dispatch(id, { type: 'subagentStarted', subagent });
  expect(await stop()).toBe('busy');
  test.control.dispatch(id, { type: 'subagentEnded', subagent });
  test.control.dispatch(id, { type: 'entryQueued', kind: 'message' });
  expect(await stop()).toBe('busy');
  expect(state()).toBe('working');
  expect(count('stop')).toBe(0);
});

it('refuses a waiting or sent queue entry even before its dispatch', async () => {
  await ready();
  expect(test.queue.enqueue({ agentId: id, kind: 'message', content: 'test' }).ok).toBeTrue();
  expect(await stop()).toBe('busy');
  expect(test.queue.claimNext(id, { containerRunning: true })).toBeDefined();
  expect(await stop()).toBe('busy');
  expect(count('stop')).toBe(0);
});

it('serializes a new start and rejects an old start ID', async () => {
  await ready();
  host.stopDelayMs = 40;
  const first = stop();
  start();
  expect(await first).toBe('changed');
  await waitFor(() => state() === 'ready');
  expect(await stop()).toBe('changed');
  expect(count('stop')).toBe(1);
  expect(host.isRunning('agent-mira')).toBeTrue();
  expect(await stop(2)).toBe('stopped');
});

it('reports failure after retries and lets the next start recover the orphan', async () => {
  await ready();
  host.stopFailures = STOP_ATTEMPTS;
  expect(await stop()).toBe('failed');
  expect(test.control.stopState(id)).toBe('failed');
  expect(host.isRunning('agent-mira')).toBeTrue();
  expect(count('stop')).toBe(STOP_ATTEMPTS);
  await ready();
  expect(count('stop')).toBe(STOP_ATTEMPTS + 1);
});
