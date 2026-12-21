import { describe, expect, it } from 'bun:test';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import {
  SERVER_SETTINGS_BODY_LIMIT_BYTES,
  type ServerSettingsView,
} from '@taube-bot/settings/contracts';
import { openServerSettings } from '@taube-bot/settings/server-domain';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import type { MiddlewareHandler } from 'hono';
import { join } from 'node:path';
import { createSettingsRoutes } from './settings-routes';

const MIGRATIONS = join(import.meta.dir, '../../../../migrations');
const GIB = 1024 ** 3;
const NOW = new Date('2026-12-21T09:30:00.000Z');
const PATH = '/server';
const allowAll: MiddlewareHandler = (_c, next) => next();
const denyAll: MiddlewareHandler = async (c) => c.json({ code: 'auth.unauthenticated' }, 401);

function migratedDatabase() {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: MIGRATIONS });
  return db;
}

function routes(options: { guard?: MiddlewareHandler; hostBytes?: number | undefined } = {}) {
  const clock = createManualClock(NOW);
  const settings = openServerSettings({
    db: migratedDatabase(),
    clock,
    logger: createLogger({ level: 'error', clock, write: () => undefined }),
    hostMemoryBytes: async () => ('hostBytes' in options ? options.hostBytes : 8 * GIB),
    publish: () => undefined,
  });
  return createSettingsRoutes({ settings, guard: options.guard ?? allowAll });
}

const patch = (app: ReturnType<typeof routes>, body: string) =>
  app.request(PATH, { method: 'PATCH', body, headers: { 'content-type': 'application/json' } });

describe('/api/settings/server', () => {
  it('§11.3: GET answers the defaults and the host memory', async () => {
    const response = await routes().request(PATH);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      settings: {
        idleMinutes: 20,
        maxRunning: 2,
        memoryPerContainerMib: 3072,
        revision: 0,
        updatedAt: null,
      },
      host: { memTotalBytes: 8 * GIB },
    } satisfies ServerSettingsView);
  });

  it('E76: PATCH saves the change and answers the new view', async () => {
    const app = routes();

    const response = await patch(app, JSON.stringify({ idleMinutes: 5 }));

    expect(response.status).toBe(200);
    expect(((await response.json()) as ServerSettingsView).settings.idleMinutes).toBe(5);
    expect(((await (await app.request(PATH)).json()) as ServerSettingsView).settings.revision).toBe(
      1,
    );
  });

  it.each([
    ['an idle time below 5 min', JSON.stringify({ idleMinutes: 4 })],
    ['an idle time above 120 min', JSON.stringify({ idleMinutes: 121 })],
    ['a memory off the 0.5 GiB steps', JSON.stringify({ memoryPerContainerMib: 3000 })],
    ['an empty change', '{}'],
    ['a field that is no server setting', JSON.stringify({ idleMinutes: 20, theme: 'dark' })],
    ['a body that is no JSON', '{"idleMinutes":'],
  ])('answers 400 shared.invalid-input for %s', async (_name, body) => {
    const response = await patch(routes(), body);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: 'shared.invalid-input' });
  });

  it('refuses a body over the limit whole, with 413', async () => {
    const body = JSON.stringify({
      idleMinutes: 20,
      padding: 'x'.repeat(SERVER_SETTINGS_BODY_LIMIT_BYTES),
    });

    const response = await patch(routes(), body);

    expect(response.status).toBe(413);
  });

  it('§8.4, E72: answers 409 when maxRunning × memory exceeds the budget', async () => {
    const response = await patch(routes(), JSON.stringify({ memoryPerContainerMib: 4096 }));

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: 'runtime.memory-over-budget' });
  });

  it('answers 503 for a memory change while the launcher cannot tell the host memory', async () => {
    const app = routes({ hostBytes: undefined });

    const memory = await patch(app, JSON.stringify({ memoryPerContainerMib: 2048 }));
    const idle = await patch(app, JSON.stringify({ idleMinutes: 30 }));

    expect(memory.status).toBe(503);
    expect(await memory.json()).toEqual({ code: 'settings.host-unavailable' });
    expect(idle.status).toBe(200);
  });

  it('§11.4: answers nothing to a request without a session', async () => {
    const app = routes({ guard: denyAll });

    expect((await app.request(PATH)).status).toBe(401);
    expect((await patch(app, JSON.stringify({ idleMinutes: 30 }))).status).toBe(401);
  });
});
