import { describe, expect, it } from 'bun:test';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { createManualClock } from '@taube-bot/platform/server-kit';
import { type ExecClientFrame } from '@taube-bot/platform/launcher-client';
import { execIdFor, type ExecRequest } from '@taube-bot/platform/launcher-contracts';
import { AgentId, ok } from '@taube-bot/shared/contracts';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import { openLogins, type LoginLauncher } from './index';

const at = new Date('2026-03-01T10:00:00.000Z');
const token = 'sk-ant-oat01-' + 'synthetic'.repeat(7);
const output = (data: string): ExecClientFrame => ({ type: 'output', stream: 'stdout', data });
const end: ExecClientFrame = { type: 'exit', exitCode: 0 };
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 1));

function fixture(modes = ['acceptEdits'], rejectCode = false) {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: join(import.meta.dir, '../../../../migrations') });
  const clock = createManualClock(at);
  const inputs: string[] = [];
  const commands: ExecRequest[] = [];
  const removed: string[] = [];
  const seals: string[] = [];
  const launcher: LoginLauncher = {
    recreate: async (name, body) => {
      expect(String(body.role)).toBe(String(name));
      expect(body.claudeToken).toBeUndefined();
      return ok({ action: 'created', containerId: 'synthetic' });
    },
    start: async () => ok(undefined),
    remove: async (name) => {
      removed.push(name);
      return ok(undefined);
    },
    exec: async (name, request, options) => {
      commands.push(request);
      const frames = request.tty
        ? loginFrames(inputs, rejectCode, options?.signal)
        : probeFrames(modes);
      return ok({
        frames,
        execId: execIdFor(name, crypto.randomUUID()),
        kill: async () => ok(undefined),
        input: async (data) => {
          inputs.push(data);
          return ok(undefined);
        },
      });
    },
  };
  const cipher = {
    seal: (value: string) => {
      seals.push(value);
      return Buffer.from('sealed');
    },
    open: () => token,
  };
  const service = openLogins({ db, clock, launcher, cipher, refresh: () => undefined });
  const state = () => {
    const row = service.list().find((item) => item.backend === 'claude');
    if (!row) throw new Error('missing status');
    return row;
  };
  return { service, state, clock, inputs, commands, removed, seals };
}
async function* loginFrames(inputs: string[], rejectCode: boolean, signal?: AbortSignal) {
  yield output('Open https://claude.ai/oauth/');
  yield output('authorize?state=xyz\n');
  while (!inputs.length && !signal?.aborted) await flush();
  if (rejectCode) {
    yield output('OAuth\x1b[1CErr');
    yield output('or: synthetic failure\nEnter\x1b[1Cto\x1b[1Cretry');
    while (!signal?.aborted) await flush();
    return;
  }
  yield output(token.slice(0, 20));
  yield output(token.slice(20) + '\n');
  yield end;
}
async function* probeFrames(modes: string[]) {
  yield output(
    JSON.stringify({
      targets: [
        {
          id: 'claude',
          modeIds: modes,
          effortIds: ['low'],
          modelIds: ['synthetic-model'],
        },
      ],
    }),
  );
  yield end;
}

describe('§11.7: isolated backend login', () => {
  it('serializes a PTY, binds the code to its session and probes with only the new credential', async () => {
    const { service, state, commands, inputs, seals, removed } = fixture();
    expect(await service.command({ action: 'start', backend: 'claude' })).toBe(true);
    expect(await service.command({ action: 'start', backend: 'claude' })).toBe(false);
    await flush();
    const session = state().session;
    if (!session) throw new Error('missing challenge');
    expect(session.url).toBe('https://claude.ai/oauth/authorize?state=xyz');
    expect(
      await service.command({
        action: 'code',
        backend: 'claude',
        code: 'x',
        id: crypto.randomUUID(),
      }),
    ).toBe(false);
    const request = {
      action: 'code',
      backend: 'claude',
      code: 'sample#code',
      id: session.id,
    } as const;
    expect(await service.command(request)).toBe(true);
    expect(await service.command(request)).toBe(false);
    await flush();
    await flush();
    expect(commands[0]).toMatchObject({ tty: true, argv: ['claude', 'setup-token'] });
    expect(commands[1]).toMatchObject({
      argv: ['taube', 'surfaces', 'claude', '--models'],
      env: { CLAUDE_CODE_OAUTH_TOKEN: token },
    });
    expect(inputs).toEqual(['\x1b[200~sample#code\x1b[201~\r']);
    expect(seals).toEqual([token]);
    expect(removed).toEqual(['login-claude']);
    expect(state()).toMatchObject({
      state: 'ready',
      mode: 'acceptEdits',
      session: null,
      result: 'success',
    });
    expect(service.targets()).toEqual([
      { target: 'claude', models: ['synthetic-model'], efforts: ['low'] },
    ]);
    expect(JSON.stringify(service.list())).not.toContain('synthetic');
  });
  it('closes a rejected code prompt without exposing the transcript or waiting for exit', async () => {
    const { service, state, seals, removed } = fixture([], true);
    await service.command({ action: 'start', backend: 'claude' });
    await flush();
    const session = state().session;
    if (!session) throw new Error('missing challenge');
    await service.command({
      action: 'code',
      backend: 'claude',
      code: 'sample#code',
      id: session.id,
    });
    await flush();
    await flush();
    expect(state()).toMatchObject({ result: 'failed', session: null });
    expect(JSON.stringify(state())).not.toContain('synthetic');
    expect(seals).toEqual([]);
    expect(removed).toEqual(['login-claude']);
  });
  it('aborts after ten minutes, removes the container and ignores late token output', async () => {
    const { service, state, clock, removed, seals } = fixture();
    await service.command({ action: 'start', backend: 'claude' });
    await flush();
    clock.advance(600000);
    await flush();
    await flush();
    expect(removed).toEqual(['login-claude']);
    expect(state().result).toBe('timeout');
    expect(seals).toHaveLength(0);
  });
  it('records auth failures separately from success and drops expired targets', () => {
    const { service, state } = fixture();
    service.turn('claude', 'finished');
    service.turn('claude', 'loginExpired');
    expect(state()).toMatchObject({
      state: 'expired',
      lastSuccess: at.toISOString(),
      lastFailure: at.toISOString(),
    });
    expect(service.targets()).toHaveLength(0);
  });
});

it('§10.2: checks the first start and a replacement and refuses a missing mode', async () => {
  const agent = AgentId.parse('writer');
  const signal = new AbortController().signal;
  const { service, commands } = fixture();
  await service.check(agent, 'claude', false, signal);
  await service.check(agent, 'claude', false, signal);
  expect(commands).toHaveLength(1);
  await service.check(agent, 'claude', true, signal);
  expect(commands).toHaveLength(2);
  const missing = fixture(['read-only']);
  expect(await missing.service.check(agent, 'claude', true, signal)).toBe('session-mode-missing');
  expect(missing.state().state).toBe('missing-mode');
  expect(missing.service.targets()).toEqual([]);
});

it('§11.7: different backends run independently and cancellation removes each PTY', async () => {
  const { service, commands, removed } = fixture();
  await service.command({ action: 'start', backend: 'codex' });
  await service.command({ action: 'start', backend: 'grok' });
  await flush();
  expect(commands.map((c) => c.argv)).toEqual([
    ['codex', 'login', '--device-auth'],
    ['grok', 'login', '--device-auth'],
  ]);
  const rows = service.list().filter((row) => !!row.session);
  for (const row of rows) {
    if (row.session)
      await service.command({ action: 'cancel', backend: row.backend, id: row.session.id });
  }
  await flush();
  await flush();
  expect(removed.sort()).toEqual(['login-codex', 'login-grok']);
});
