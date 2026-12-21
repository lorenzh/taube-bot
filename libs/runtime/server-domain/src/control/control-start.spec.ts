import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { useFakeLauncher, type FakeLauncher } from '@taube-bot/platform/launcher-client/testing';
import type { ManualClock } from '@taube-bot/platform/server-kit';
import { AgentId } from '@taube-bot/shared/contracts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createFakeHost, type FakeHost } from './control-test-host';
import {
  createControlTest,
  createTestClock,
  removeControlTest,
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

function queueEntry(agentId: AgentId, kind: 'message' | 'routine' = 'message') {
  const entry = test.queue.enqueue({ agentId, kind, content: `synthetic ${kind}` });
  if (!entry.ok) throw new Error(entry.code);
  test.control.dispatch(agentId, { type: 'entryQueued', kind });
}

const operations = () =>
  fake.calls.map(({ operation, params }) => `${operation}:${params['name'] ?? ''}`);
const state = (agentId: AgentId) => test.control.status(agentId).state;
const commands = () => host.execs.map(({ argv }) => argv.slice(0, 4).join(' '));

describe('container control: start', () => {
  it('§2.2: a message starts the container: instructions, container, init, token, Taube, setup', async () => {
    const mira = test.createAgent('Mira');

    queueEntry(mira);
    await waitFor(() => state(mira) === 'working', 'working');

    expect(operations().filter((op) => op !== 'events:' && op !== 'exec:agent-mira')).toEqual([
      'ensure:agent-mira',
      'start:agent-mira',
    ]);
    expect(fake.calls.find(({ operation }) => operation === 'ensure')?.body).toEqual({
      role: 'agent',
      limits: { memoryBytes: 3 * 1024 ** 3, cpus: 2 },
      timezone: 'Europe/Berlin',
    });
    expect(commands()).toEqual([
      expect.stringContaining('init-done'),
      expect.stringContaining('/run/taube-bot/token'),
      'taube config set defaults.permissionMode',
      'taube config set defaults.allow',
      'taube config set defaults.targets.claude',
      'taube config set defaults.targets.codex',
      'taube config set maxSessions',
      'taube config set queueTimeoutMs',
      'taube-bot-setup global',
      'taube-bot-setup agent',
    ]);
    expect(test.forwarded).toEqual(['mira:runNextTurn']);
  });

  it('§11.1: reports every status change, so the app shows the start phases live', async () => {
    const mira = test.createAgent('Mira');

    queueEntry(mira);
    await waitFor(() => state(mira) === 'working', 'working');

    const states = test.statusChanges.map((change) => change.replace('mira:', ''));
    expect(states[0]).toBe('starting');
    expect(states.at(-1)).toBe('working');
    expect(new Set(states)).toEqual(new Set(['starting', 'working']));
  });

  it('§3: the server writes the AGENTS.md of a stopped agent before its next start', async () => {
    const mira = test.createAgent('Mira');
    const updated = test.agents.update(mira, { instruction: 'Keep notes short.\n' });
    expect(updated.ok).toBe(true);

    queueEntry(mira);
    await waitFor(() => fake.calls.some(({ operation }) => operation === 'ensure'), 'ensure');

    const workspace = readFileSync(join(test.dataDir, 'workspaces', 'mira', 'AGENTS.md'), 'utf8');
    expect(workspace).toContain('Keep notes short.');
    const global = readFileSync(join(test.dataDir, 'global', 'AGENTS.md'), 'utf8');
    expect(global).toContain('Time zone: Europe/Berlin');
  });

  it('§3.3: the start script reports the shared files and the Taube version', async () => {
    const mira = test.createAgent('Mira');

    queueEntry(mira);
    await waitFor(() => state(mira) === 'working', 'working');

    expect(test.initReports).toEqual([
      {
        sharedFiles: { codexConfigSha256: 'ab12', codexAgentsTarget: null },
        taubeVersion: '0.9.0',
      },
    ]);
  });

  it('§2.1: two messages and a routine at a stopped container lead to exactly one start', async () => {
    const mira = test.createAgent('Mira');

    queueEntry(mira);
    queueEntry(mira);
    queueEntry(mira, 'routine');
    await waitFor(() => state(mira) === 'working', 'working');

    expect(operations().filter((op) => op.startsWith('start:'))).toEqual(['start:agent-mira']);
    expect(test.forwarded).toEqual(['mira:runNextTurn']);
  });

  it('§3.4: the second start of the same container runs no setup script again', async () => {
    const mira = test.createAgent('Mira');
    queueEntry(mira);
    await waitFor(() => state(mira) === 'working', 'working');
    test.control.dispatch(mira, { type: 'turnEnded', nextEntry: null });
    clock.advance(20 * 60_000);
    await waitFor(() => !host.isRunning('agent-mira'), 'stop');
    host.execs.length = 0;

    queueEntry(mira);
    await waitFor(() => state(mira) === 'working', 'working again');

    expect(commands().filter((command) => command.startsWith('taube-bot-setup'))).toEqual([]);
  });

  it('§3.4: a failing taube config set fails the start with the cause Taube configuration', async () => {
    const mira = test.createAgent('Mira');
    host.taubeConfigExit = 2;

    queueEntry(mira);
    await waitFor(() => state(mira) === 'error', 'error');

    expect(test.control.status(mira)).toMatchObject({ cause: 'taube-config', during: 'start' });
  });

  it('§8.4: a start over the memory budget fails with the cause memory', async () => {
    const mira = test.createAgent('Mira');
    host.failNext.start = 'launcher.budget-exceeded';

    queueEntry(mira);
    await waitFor(() => state(mira) === 'error', 'error');

    expect(test.control.status(mira)).toMatchObject({ cause: 'memory', during: 'start' });
  });

  it('§2.4: keeps status, last activity, start and container in the database', async () => {
    const mira = test.createAgent('Mira');

    queueEntry(mira);
    await waitFor(() => state(mira) === 'working', 'working');

    const row = test.db.$client
      .query('SELECT status, last_activity_at, start_id, container_id FROM runtime_containers')
      .get();
    expect(row).toEqual({
      status: JSON.stringify({ state: 'working', startId: 1, subagents: [], vaultRuns: 0 }),
      last_activity_at: '2026-12-21T09:30:00.000Z',
      start_id: 1,
      container_id: 'c0ffee01',
    });
  });
});
