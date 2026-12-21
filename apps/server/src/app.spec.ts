import { describe, expect, it } from 'bun:test';
import { createAuthDomain } from '@taube-bot/auth/server-domain';
import { DB_ERROR, openMemoryDatabase, type MigrationFailure } from '@taube-bot/platform/db';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, createUnavailableApp, HEALTH_PATH } from './app';

const PUBLIC_ORIGIN = 'https://bot.example.com';
const FAILED: MigrationFailure = {
  ok: false,
  code: DB_ERROR.migrationFailed,
  migration: '0002_synthetic',
  cause: 'SQLITE_ERROR',
  backupFile: '/data/backup/pre-migration-20261220T101530Z.sqlite',
};
const serverAt = (address: string) => ({ requestIP: () => ({ address }) });

function readyApp(webDir?: string) {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: join(import.meta.dir, '../../../migrations') });
  const clock = createManualClock(new Date('2026-03-01T10:00:00.000Z'));
  const logger = createLogger({ level: 'error', clock, write: () => undefined });
  const auth = createAuthDomain({ db, clock, publicOrigin: PUBLIC_ORIGIN, logger });
  return createApp({
    auth,
    clock,
    publicOrigin: PUBLIC_ORIGIN,
    edgeSubnet: undefined,
    ...(webDir === undefined ? {} : { webDir }),
  });
}

describe('createApp', () => {
  it('§11.4: answers the health check without a session', async () => {
    const response = await readyApp().request(HEALTH_PATH, {}, serverAt('203.0.113.7'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('answers unknown paths with 404', async () => {
    const response = await readyApp().request('/api/unknown', {}, serverAt('203.0.113.7'));

    expect(response.status).toBe(404);
  });

  it('§11.5: refuses a state-changing request from a foreign origin', async () => {
    const response = await readyApp().request(
      `${PUBLIC_ORIGIN}/api/auth/passkey/verify-authentication`,
      {
        method: 'POST',
        headers: { origin: 'https://evil.example.net', 'content-type': 'application/json' },
        body: JSON.stringify({ response: {} }),
      },
      serverAt('203.0.113.7'),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: 'server-kit.origin-forbidden' });
  });
});

describe('createApp with a web folder', () => {
  async function webApp() {
    const webDir = await mkdtemp(join(tmpdir(), 'server-web-'));
    await writeFile(join(webDir, 'index.html'), '<title>synthetic</title>');
    return readyApp(webDir);
  }

  it('§1: serves the web app on the app port', async () => {
    const response = await (
      await webApp()
    ).request('/agents/research', {}, serverAt('203.0.113.7'));

    expect(await response.text()).toBe('<title>synthetic</title>');
  });

  it('§1: leaves /api to the API routes', async () => {
    const app = await webApp();
    const health = await app.request(HEALTH_PATH, {}, serverAt('203.0.113.7'));
    const unknown = await app.request('/api/unknown', {}, serverAt('203.0.113.7'));

    expect(await health.json()).toEqual({ status: 'ok' });
    expect(unknown.status).toBe(404);
  });
});

describe('createUnavailableApp', () => {
  it('§10.4: health names the failed migration with 503', async () => {
    const response = await createUnavailableApp(FAILED).request(HEALTH_PATH);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: 'error',
      code: 'db.migration-failed',
      migration: '0002_synthetic',
      cause: 'SQLITE_ERROR',
    });
  });
});
