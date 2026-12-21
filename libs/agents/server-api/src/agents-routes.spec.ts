import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { Agent } from '@taube-bot/agents/contracts';
import { openAgents } from '@taube-bot/agents/server-domain';
import { openDatabase, runMigrations, type Database } from '@taube-bot/platform/db';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { AgentId } from '@taube-bot/shared/contracts';
import type { MiddlewareHandler } from 'hono';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgentsRoutes } from './agents-routes';

const MIGRATIONS = join(import.meta.dir, '../../../../migrations');
const NOW = new Date('2026-12-21T09:30:00.000Z');
const UNAUTHORIZED = 401;
const allowAll: MiddlewareHandler = (_c, next) => next();

let dataDir: string;
let db: Database;
let runningTurns: Set<AgentId>;
let failingCleanup = false;

function createRoutes(guard: MiddlewareHandler = allowAll) {
  const service = openAgents({
    db,
    dataDir,
    clock: createManualClock(NOW),
    logger: createLogger({ level: 'error', clock: createManualClock(NOW), write: () => undefined }),
    isTurnRunning: (id) => runningTurns.has(id),
  });
  service.ensureTaube();
  service.onDelete(() => {
    if (failingCleanup) throw new Error('launcher unreachable');
  });
  return createAgentsRoutes({
    service,
    guard,
    targets: () => [
      { target: 'codex', models: ['small'], efforts: ['low'] },
      { target: 'claude', models: ['other'], efforts: ['high'] },
    ],
  });
}

function send(method: string, path: string, body?: unknown, guard?: MiddlewareHandler) {
  const init = body === undefined ? { method } : { method, body: JSON.stringify(body) };
  return createRoutes(guard).request(path, init);
}

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-agents-api-'));
  db = openDatabase(join(dataDir, 'db', 'taube-bot.sqlite'));
  runMigrations(db, {
    migrationsFolder: MIGRATIONS,
    backupDir: join(dataDir, 'backup'),
    now: () => NOW,
  });
  runningTurns = new Set();
  failingCleanup = false;
});

afterEach(() => {
  db.$client.close();
  rmSync(dataDir, { recursive: true, force: true });
});

describe('/api/agents', () => {
  it('§9.1: lists Taube first', async () => {
    await send('POST', '/', { name: 'Anna', backend: 'codex' });

    const response = await send('GET', '/');

    const agents = Agent.array().parse(await response.json());
    expect<string[]>(agents.map(({ id }) => id)).toEqual(['taube', 'anna']);
  });

  it('§9.1: creates an agent that works as orchestrator', async () => {
    const response = await send('POST', '/', { name: 'Mira', backend: 'grok' });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ id: 'mira', workingMode: 'orchestrator' });
  });

  it.each([5, 120])('§2: accepts an idle time of %i min', async (idleMinutes) => {
    const response = await send('POST', '/', { name: 'Mira', backend: 'grok', idleMinutes });

    expect(response.status).toBe(201);
  });

  it.each([4, 121])('§2: rejects an idle time of %i min', async (idleMinutes) => {
    const response = await send('POST', '/', { name: 'Mira', backend: 'grok', idleMinutes });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: 'shared.invalid-input' });
  });

  it('rejects a body that is not JSON', async () => {
    const response = await createRoutes().request('/', { method: 'POST', body: 'name=Mira' });

    expect(response.status).toBe(400);
  });

  it('§9.1: refuses the name Taube for a new agent', async () => {
    const response = await send('POST', '/', { name: 'Taube', backend: 'claude' });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: 'agents.reserved-id' });
  });

  it('answers an unknown agent with 404', async () => {
    const response = await send('GET', '/nobody');

    expect(await response.json()).toEqual({ code: 'agents.not-found' });
    expect(response.status).toBe(404);
  });

  it('§9.1: renames an agent', async () => {
    const response = await send('PATCH', '/taube', { name: 'Dove' });

    expect(await response.json()).toMatchObject({ id: 'taube', name: 'Dove' });
  });

  it('§9.1: backend change refused during a turn', async () => {
    runningTurns.add(AgentId.parse('taube'));

    const response = await send('PATCH', '/taube', { backend: 'codex' });

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: 'agents.turn-running' });
  });

  it('§9.1: Taube cannot be deleted', async () => {
    const response = await send('DELETE', '/taube');

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: 'agents.taube-undeletable' });
  });

  it('§9.1: deletes an agent', async () => {
    await send('POST', '/', { name: 'Mira', backend: 'grok' });

    expect((await send('DELETE', '/mira')).status).toBe(204);
    expect((await send('GET', '/mira')).status).toBe(404);
  });

  it('§9.1: answers a failed cleanup with 500 and keeps the agent', async () => {
    await send('POST', '/', { name: 'Mira', backend: 'grok' });
    failingCleanup = true;

    const response = await send('DELETE', '/mira');

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ code: 'agents.delete-failed' });
    expect((await send('GET', '/mira')).status).toBe(200);
  });

  it('runs every route behind the guard', async () => {
    const deny: MiddlewareHandler = (c) => Promise.resolve(c.json({}, UNAUTHORIZED));

    expect((await send('GET', '/', undefined, deny)).status).toBe(UNAUTHORIZED);
  });
});

it('§9.1: checks model and effort against the selected backend before saving', async () => {
  const change = (patch: unknown) => send('PATCH', '/taube', patch);
  expect((await send('PATCH', '/missing', { model: 'small' })).status).toBe(404);
  expect((await change({ backend: 'codex', model: 'other' })).status).toBe(400);
  expect((await change({ backend: 'codex', effort: 'high' })).status).toBe(400);
  expect(await (await send('GET', '/taube')).json()).toMatchObject({ backend: 'claude' });
  expect((await change({ backend: 'codex', model: 'small', effort: 'low' })).status).toBe(200);
  expect((await change({ effort: 'high' })).status).toBe(400);
  expect((await change({ model: null, effort: null })).status).toBe(200);
  expect(
    (await send('POST', '/', { name: 'Ada', backend: 'codex', model: 'missing' })).status,
  ).toBe(400);
});
