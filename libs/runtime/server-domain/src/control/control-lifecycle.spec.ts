import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { useFakeLauncher, type FakeLauncher } from '@taube-bot/platform/launcher-client/testing';
import type { ManualClock } from '@taube-bot/platform/server-kit';
import { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { createHash } from 'node:crypto';
import { STOP_ATTEMPTS } from './control.constants';
import { createFakeHost, type FakeHost } from './control-test-host';
import {
  createControlTest,
  createTestClock,
  MINUTE,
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
}

const state = (agentId: AgentId) => test.control.status(agentId).state;
const count = (operation: string) =>
  fake.calls.filter((call) => call.operation === operation).length;
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** The token the server wrote into the container on its last start. */
function writtenToken(): string {
  const writes = host.execs.filter(({ argv }) => argv.join(' ').includes('/run/taube-bot/token'));
  const write = writes.at(-1);
  return write?.stdin ?? '';
}

/** Starts the agent's container; its turn runs. */
async function working(name = 'Mira'): Promise<AgentId> {
  const agentId = test.createAgent(name);
  queueMessage(agentId);
  await waitFor(() => state(agentId) === 'working', `${name} working`);
  return agentId;
}

async function ready(name = 'Mira'): Promise<AgentId> {
  const agentId = await working(name);
  test.control.dispatch(agentId, { type: 'turnEnded', nextEntry: null });
  return agentId;
}

describe('container control: token', () => {
  it('§8.2: each start writes a new token on stdin and stores only its hash', async () => {
    const mira = await working();
    const token = writtenToken();

    const write = host.execs.find(({ stdin }) => stdin === token);
    expect(write?.argv.join(' ')).toContain('umask 0377');
    expect(token).toHaveLength(43);
    expect(
      JSON.stringify(test.db.$client.query('SELECT * FROM runtime_containers').all()),
    ).not.toContain(token);
    expect(test.db.$client.query('SELECT token_hash FROM runtime_containers').get()).toEqual({
      token_hash: sha256(token),
    });
    expect(test.control.verifyToken(token)).toBe(mira);
  });

  it('§8: a token of a stopped container is refused', async () => {
    const mira = await ready();
    const token = writtenToken();

    clock.advance(20 * MINUTE);

    expect(test.control.verifyToken(token)).toBeUndefined();
    await waitFor(() => !host.isRunning('agent-mira'), 'stop');
    expect(state(mira)).toBe('stopped');
  });
});

describe('container control: idle stop', () => {
  it('§2: with the default idle time it runs after 19 min and is stopped after 20 min', async () => {
    const mira = await ready();

    clock.advance(19 * MINUTE);
    await settle();
    expect(host.isRunning('agent-mira')).toBe(true);
    clock.advance(MINUTE);

    await waitFor(() => !host.isRunning('agent-mira'), 'stop');
    expect(state(mira)).toBe('stopped');
  });

  it('§2: a container the server stopped is no crash; its next start works', async () => {
    const mira = await ready();
    clock.advance(20 * MINUTE);
    await waitFor(() => !host.isRunning('agent-mira'), 'stop');
    await settle();
    expect(state(mira)).toBe('stopped');

    queueMessage(mira);

    await waitFor(() => state(mira) === 'working', 'working again');
  });

  it('§2.2: the late die of the stopped container does not fail the next start', async () => {
    const mira = await ready();
    host.crashQuietly('agent-mira');
    clock.advance(20 * MINUTE);
    await waitFor(() => count('stop') === 1, 'stop');

    // Docker sends the old container's `die` before the new `start`.
    host.onEnsure = () => host.emit('die', 'agent-mira');

    queueMessage(mira);

    await waitFor(() => state(mira) === 'working', 'working again');
  });

  it('§2.1: a stop that fails once is tried again; the next start ends with its die', async () => {
    const mira = await ready();
    host.stopFailures = 1;
    clock.advance(20 * MINUTE);
    await waitFor(() => !host.isRunning('agent-mira'), 'stop');

    queueMessage(mira);
    await waitFor(() => state(mira) === 'working', 'working again');
    host.crashQuietly('agent-mira');
    host.emit('die', 'agent-mira');

    await waitFor(() => state(mira) === 'error', 'error');
    expect(test.control.status(mira)).toMatchObject({ cause: 'container-exited' });
  });

  it('§2.1: a container whose stop keeps failing is stopped before its next start', async () => {
    const mira = await ready();
    host.stopFailures = STOP_ATTEMPTS;
    clock.advance(20 * MINUTE);
    await waitFor(() => count('stop') === STOP_ATTEMPTS, 'stop attempts');
    await settle();
    expect(host.isRunning('agent-mira')).toBe(true);
    expect(state(mira)).toBe('stopped');

    queueMessage(mira);
    await waitFor(() => state(mira) === 'working', 'working again');
    expect(count('stop')).toBe(STOP_ATTEMPTS + 1);
    host.crashQuietly('agent-mira');
    host.emit('die', 'agent-mira');

    await waitFor(() => state(mira) === 'error', 'error');
  });
});

describe('container control: unexpected end', () => {
  it('§2.1: a container that dies while ready goes to error "container exited"', async () => {
    const mira = await ready();

    host.crashQuietly('agent-mira');
    host.emit('die', 'agent-mira');

    await waitFor(() => state(mira) === 'error', 'error');
    expect(test.control.status(mira)).toMatchObject({ cause: 'container-exited', during: 'run' });
  });

  it('§8.4: an OOM during a turn ends in error "memory"; the next message starts exactly once', async () => {
    const mira = await working();
    test.control.dispatch(mira, {
      type: 'subagentStarted',
      subagent: TaubeSessionId.parse('sub-1'),
    });
    const token = writtenToken();

    host.emit('oom', 'agent-mira');
    await waitFor(() => state(mira) === 'error', 'error');
    await waitFor(() => !host.isRunning('agent-mira'), 'stop');

    expect(test.control.status(mira)).toMatchObject({ cause: 'memory', nextAttempt: null });
    expect(test.control.verifyToken(token)).toBeUndefined();
    expect(test.forwarded).toEqual([
      'mira:runNextTurn',
      'mira:abortRunningTurn',
      'mira:abortSubagents',
    ]);
    clock.advance(10 * MINUTE);
    await settle();
    expect(count('start')).toBe(1);

    queueMessage(mira);
    await waitFor(() => state(mira) === 'working', 'working again');
    expect(count('start')).toBe(2);
  });

  it('§2.2: a container that ended while the event stream was down is found when it reconnects', async () => {
    const mira = await ready();
    host.breakEvents();
    host.crashQuietly('agent-mira');
    await settle();

    clock.advance(5_000);

    await waitFor(() => state(mira) === 'error', 'error');
    expect(test.control.status(mira)).toMatchObject({ cause: 'container-exited' });
  });
});

describe('container control: slots', () => {
  it('§8: with three agents requested at once at most two containers run', async () => {
    const [mira, otto] = [await ready('Mira'), await working('Otto')];
    const lena = test.createAgent('Lena');
    test.control.dispatch(mira, {
      type: 'subagentStarted',
      subagent: TaubeSessionId.parse('sub-1'),
    });

    queueMessage(lena);
    await settle();
    expect(state(lena)).toBe('starting');
    expect(host.isRunning('agent-lena')).toBe(false);

    test.control.dispatch(otto, { type: 'turnEnded', nextEntry: null });

    await waitFor(() => state(lena) === 'working', 'lena working');
    const lifecycle = fake.calls.map(
      ({ operation, params }) => `${operation}:${params['name'] ?? ''}`,
    );
    expect(lifecycle.indexOf('stop:agent-otto')).toBeLessThan(
      lifecycle.indexOf('ensure:agent-lena'),
    );
    expect(state(mira)).toBe('ready');
  });

  it('§8.4: the next container starts only once the evicted one has stopped', async () => {
    const [mira, otto] = [await ready('Mira'), await working('Otto')];
    host.stopDelayMs = 300;
    host.runningLimit = 2;
    const lena = test.createAgent('Lena');
    test.control.dispatch(mira, {
      type: 'subagentStarted',
      subagent: TaubeSessionId.parse('sub-1'),
    });
    queueMessage(lena);
    await settle();

    test.control.dispatch(otto, { type: 'turnEnded', nextEntry: null });

    await waitFor(() => state(lena) === 'working' || state(lena) === 'error', 'lena started');
    expect(state(lena)).toBe('working');
    expect(host.isRunning('agent-otto')).toBe(false);
  });
});
