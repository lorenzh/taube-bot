import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { SETUP_TIME_LIMIT_MS } from '@taube-bot/agents/contracts';
import { useFakeLauncher, type FakeLauncher } from '@taube-bot/platform/launcher-client/testing';
import type { ManualClock } from '@taube-bot/platform/server-kit';
import { AgentId } from '@taube-bot/shared/contracts';
import { KILL_GRACE_MS } from './control.constants';
import { createFakeHost, type FakeHost } from './control-test-host';
import {
  createControlTest,
  createTestClock,
  removeControlTest,
  settle,
  waitFor,
  type ControlTest,
} from './control-test-setup';

const startFake = useFakeLauncher();
let host: FakeHost;
let clock: ManualClock;
let fake: FakeLauncher;
let test: ControlTest;

beforeEach(() => {
  host = createFakeHost();
  clock = createTestClock();
  // The client keeps real time: jumps of the test clock never time out its requests.
  const setup = startFake(host.handlers);
  fake = setup.fake;
  test = createControlTest(setup.client, clock);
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

async function failedAttempt(agentId: AgentId, attempts: number) {
  await waitFor(
    () => count('start') === attempts && state(agentId) === 'error',
    `attempt ${attempts}`,
  );
  await waitFor(() => !host.isRunning('agent-mira'), 'stop');
}

describe('container control: setup', () => {
  it('§2: setup.sh with exit 1 fails, shows its output, retries twice, then pushes; the message stays', async () => {
    const mira = test.createAgent('Mira');
    host.setup.agent = 1;

    const entry = queueMessage(mira);
    await failedAttempt(mira, 1);
    expect(test.control.status(mira)).toMatchObject({ cause: 'setup-agent', nextAttempt: 1 });
    expect(test.control.setupOutput(mira)).toEqual(['setup agent']);
    clock.advance(30_000);
    await failedAttempt(mira, 2);
    clock.advance(120_000);
    await failedAttempt(mira, 3);

    expect(test.control.status(mira)).toMatchObject({ cause: 'setup-agent', nextAttempt: null });
    await waitFor(() => test.forwarded.length > 0, 'push');
    expect(test.forwarded).toEqual(['mira:notifyPush']);
    expect(test.queue.findByRequestId(entry.requestId)?.status).toBe('waiting');

    host.setup.agent = 0;
    test.control.dispatch(mira, { type: 'retryRequested' });
    await waitFor(() => state(mira) === 'working', 'working after retry');
  });

  it('§3.4: a setup script that hangs past 15 min and ignores the kill fails the start and frees the slot', async () => {
    const [mira, otto] = [test.createAgent('Mira'), test.createAgent('Otto')];
    host.setup.global = 'hang';

    queueMessage(mira);
    await waitFor(() => host.execs.some(({ argv }) => argv[0] === 'taube-bot-setup'), 'setup');
    clock.advance(SETUP_TIME_LIMIT_MS);
    await waitFor(() => host.kills.length === 1, 'TERM');
    clock.advance(KILL_GRACE_MS);
    await waitFor(() => host.kills.length === 2, 'KILL');
    clock.advance(KILL_GRACE_MS);

    await waitFor(() => state(mira) === 'error', 'error');
    expect(host.kills).toEqual(['TERM', 'KILL']);
    expect(test.control.status(mira)).toMatchObject({ cause: 'setup-global' });
    // SetupRunner.run has settled: the only setup slot takes the next script at once.
    host.setup.global = 0;
    queueMessage(otto);
    await waitFor(() => state(otto) === 'working', 'otto working');
  });
});

describe('container control: delete', () => {
  it('§9.1: deleting a running agent revokes its token and removes its container without a stop effect', async () => {
    const mira = test.createAgent('Mira');
    queueMessage(mira);
    await waitFor(() => state(mira) === 'working', 'working');
    const token = host.execs.find(({ stdin }) => stdin !== undefined)?.stdin ?? '';

    await test.control.onAgentDeleted(mira);

    expect(count('remove')).toBe(1);
    expect(count('stop')).toBe(0);
    expect(test.control.verifyToken(token)).toBeUndefined();
    expect(state(mira)).toBe('stopped');
    expect(test.db.$client.query('SELECT * FROM runtime_containers').all()).toEqual([]);
  });

  it('§9.1: deleting an agent during its setup ends the script run and frees the setup slot', async () => {
    const [mira, otto] = [test.createAgent('Mira'), test.createAgent('Otto')];
    host.setup.global = 'hang';
    queueMessage(mira);
    await waitFor(() => host.execs.some(({ argv }) => argv[0] === 'taube-bot-setup'), 'setup');

    const deleting = test.control.onAgentDeleted(mira);
    await waitFor(() => host.kills.length === 1, 'TERM');
    clock.advance(2 * KILL_GRACE_MS);
    await deleting;

    host.setup.global = 0;
    queueMessage(otto);
    await waitFor(() => state(otto) === 'working', 'otto working');
    await settle();
    expect(count('remove')).toBe(1);
  });

  it('§9.1: deleting an agent that waits for the setup slot ends at once', async () => {
    const [mira, otto] = [test.createAgent('Mira'), test.createAgent('Otto')];
    host.setup.global = 'hang';
    queueMessage(mira);
    await waitFor(() => host.execs.some(({ argv }) => argv[0] === 'taube-bot-setup'), 'setup');
    queueMessage(otto);
    await waitFor(() => {
      const status = test.control.status(otto);
      return status.state === 'starting' && status.phase === 'setup-global';
    }, 'otto waits for the slot');
    await settle();

    let deleted = false;
    void test.control.onAgentDeleted(otto).then(() => (deleted = true));

    await waitFor(() => deleted, 'delete');
    expect(host.kills).toEqual([]);
    expect(count('remove')).toBe(1);
  });

  it('§9.1: a deleted agent keeps no setup output', async () => {
    const mira = test.createAgent('Mira');
    host.setup.global = 'until-kill';
    queueMessage(mira);
    await waitFor(() => host.execs.some(({ argv }) => argv[0] === 'taube-bot-setup'), 'setup');

    await test.control.onAgentDeleted(mira);
    await settle();

    expect(host.kills).toEqual(['TERM']);
    expect(test.control.setupOutput(mira)).toEqual([]);
  });
});

describe('container control: setup output', () => {
  it('§2.2: a new start clears the setup output of the one before', async () => {
    const mira = test.createAgent('Mira');
    host.setup.agent = 1;
    queueMessage(mira);
    await failedAttempt(mira, 1);
    expect(test.control.setupOutput(mira)).toEqual(['setup agent']);

    host.taubeConfigExit = 1;
    clock.advance(30_000);
    await failedAttempt(mira, 2);

    expect(test.control.status(mira)).toMatchObject({ cause: 'taube-config' });
    expect(test.control.setupOutput(mira)).toEqual([]);
  });
});
