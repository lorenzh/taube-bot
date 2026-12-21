import { ExecId, type ExecFrame, type LauncherEvent } from '@taube-bot/platform/launcher-contracts';
import type { Launcher } from '@taube-bot/launcher/server-domain';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { describe, expect, it } from 'bun:test';
import { createLauncherApi } from './launcher-api';

const SECRET = 'synthetic-launcher-secret';
const AUTH = { Authorization: `Bearer ${SECRET}` };
const GIB = 1024 * 1024 * 1024;
const EXEC_ID = ExecId.parse('agent-research.00000000-0000-4000-8000-000000000001');
const ENSURE = {
  role: 'agent',
  limits: { memoryBytes: 3 * GIB, cpus: 2 },
  timezone: 'Europe/Berlin',
};

async function* items<Item>(...values: Item[]): AsyncGenerator<Item> {
  yield* values;
}

/** A launcher that records calls; operations a test does not set fail the test. */
function stubLauncher(overrides: Partial<Launcher>) {
  const calls: string[] = [];
  const unexpected = (operation: string) => () => {
    throw new Error(`unexpected call: ${operation}`);
  };
  const operations = [
    'host',
    'status',
    'events',
    'ensure',
    'recreate',
    'start',
    'stop',
    'remove',
    'exec',
    'input',
    'kill',
  ] as const;
  const launcher = Object.fromEntries(
    operations.map((operation) => {
      const implementation = overrides[operation] ?? unexpected(operation);
      return [
        operation,
        (...args: unknown[]) => {
          calls.push(operation);
          return (implementation as (...a: unknown[]) => unknown)(...args);
        },
      ];
    }),
  ) as unknown as Launcher;
  return { launcher, calls };
}

function api(overrides: Partial<Launcher> = {}) {
  const { launcher, calls } = stubLauncher(overrides);
  const logLines: string[] = [];
  const logger = createLogger({
    level: 'info',
    clock: createManualClock(new Date('2026-01-01T00:00:00Z')),
    write: (line) => logLines.push(line),
  });
  const app = createLauncherApi({ launcher, secret: SECRET, logger });
  const post = (path: string, body: unknown, headers: Record<string, string> = AUTH) =>
    app.request(path, { method: 'POST', headers, body: JSON.stringify(body) });
  return { app, post, calls, logLines };
}

const lines = async (response: Response) =>
  (await response.text())
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as unknown);

describe('createLauncherApi', () => {
  it.each([
    ['without the secret', {}],
    ['with a wrong secret', { Authorization: 'Bearer guessed' }],
  ])('§8.1: rejects a request %s', async (_case, headers) => {
    const { app, calls } = api();

    const response = await app.request('/containers', { headers });

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ code: 'launcher.unauthorized' });
    expect(calls).toEqual([]);
  });

  it.each([
    ['image', 'alpine:latest'],
    ['binds', ['/:/host']],
    ['ports', { '9000/tcp': {} }],
    ['capabilities', ['SYS_ADMIN']],
    ['privileged', true],
  ])('§8.1: rejects an image, bind or privileged field (%s)', async (field, value) => {
    const { post, calls } = api();

    const response = await post('/containers/agent-research/ensure', { ...ENSURE, [field]: value });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: 'launcher.invalid-request' });
    expect(calls).toEqual([]);
  });

  it('§8.4: rejects a CPU limit below 0.1, which Docker would round to no limit', async () => {
    const { post, calls } = api();

    const response = await post('/containers/agent-research/ensure', {
      ...ENSURE,
      limits: { ...ENSURE.limits, cpus: 0.01 },
    });

    expect(response.status).toBe(400);
    expect(calls).toEqual([]);
  });

  it('§8.1: rejects a request body over 1 MiB before it reaches the launcher', async () => {
    const { post, calls } = api();

    const response = await post('/containers/agent-research/exec', {
      argv: ['echo', 'x'.repeat(1024 * 1024)],
    });

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ code: 'launcher.invalid-request' });
    expect(calls).toEqual([]);
  });

  it('§8.5: answers a refused bind source with 403 and the error code', async () => {
    const { post } = api({
      ensure: () => Promise.resolve({ ok: false, code: 'launcher.mount-rejected' }),
    });

    const response = await post('/containers/agent-research/ensure', ENSURE);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: 'launcher.mount-rejected' });
  });

  it.each(['nginx', 'server', 'agent-..%2F..%2Fetc'])(
    '§8.1: exec only in agent-* and login-* containers (%s is refused)',
    async (name) => {
      const { post, calls } = api();

      const response = await post(`/containers/${name}/exec`, { argv: ['id'] });

      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ code: 'launcher.forbidden-container' });
      expect(calls).toEqual([]);
    },
  );

  it('§8.1: ensures a container and answers with the action', async () => {
    const { post } = api({
      ensure: () => Promise.resolve({ ok: true, value: { action: 'created', containerId: 'c-1' } }),
    });

    const response = await post('/containers/agent-research/ensure', ENSURE);

    expect(await response.json()).toEqual({ action: 'created', containerId: 'c-1' });
  });

  it('§8.4: answers a start over the budget with 409 and the error code', async () => {
    const { post } = api({
      start: () => Promise.resolve({ ok: false, code: 'launcher.budget-exceeded' }),
    });

    const response = await post('/containers/agent-research/start', {});

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: 'launcher.budget-exceeded' });
  });

  it('§2.2: streams exec frames as JSON lines', async () => {
    const frames: ExecFrame[] = [
      { type: 'started', execId: EXEC_ID },
      { type: 'output', stream: 'stdout', data: 'ok\n' },
      { type: 'exit', exitCode: 0 },
    ];
    const { post } = api({
      exec: () =>
        Promise.resolve({
          ok: true,
          value: { execId: EXEC_ID, frames: items(...frames), detach: () => undefined },
        }),
    });

    const response = await post('/containers/agent-research/exec', {
      argv: ['taube', '--version'],
    });

    expect(response.headers.get('Content-Type')).toBe('application/x-ndjson');
    expect(await lines(response)).toEqual(frames);
  });

  it('§2.2: streams container events as JSON lines', async () => {
    const event: LauncherEvent = {
      type: 'oom',
      name: 'agent-research' as LauncherEvent['name'],
      role: 'agent',
      time: '2026-01-01T00:00:00.000Z',
    };
    const { app } = api({ events: () => items(event) });

    const response = await app.request('/events', { headers: AUTH });

    expect(await lines(response)).toEqual([event]);
  });

  it('§8.1: kill sends TERM when no signal is given', async () => {
    let signal = '';
    const { app } = api({
      kill: (_execId, given) => {
        signal = given;
        return Promise.resolve({ ok: true, value: undefined });
      },
    });

    const response = await app.request(`/execs/${EXEC_ID}/kill`, { method: 'POST', headers: AUTH });

    expect(response.status).toBe(204);
    expect(signal).toBe('TERM');
  });

  it('§8.1: logs neither the Claude token nor stdin of a request', async () => {
    const { post, logLines } = api({
      ensure: () => Promise.resolve({ ok: true, value: { action: 'created', containerId: 'c-1' } }),
    });

    await post('/containers/agent-research/ensure', {
      ...ENSURE,
      claudeToken: 'synthetic-claude-token',
    });

    expect(logLines).toHaveLength(1);
    expect(logLines.join('\n')).not.toContain('synthetic-claude-token');
  });
});
