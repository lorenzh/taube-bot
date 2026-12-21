import { describe, expect, it } from 'bun:test';
import { DB_ERROR, type MigrationOutcome } from '@taube-bot/platform/db';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, HEALTH_PATH } from './app';

const MIGRATED: MigrationOutcome = { ok: true, value: { applied: [], backupFile: null } };
const FAILED: MigrationOutcome = {
  ok: false,
  code: DB_ERROR.migrationFailed,
  migration: '0002_synthetic',
  cause: 'SQLITE_ERROR',
  backupFile: '/data/backup/pre-migration-20261220T101530Z.sqlite',
};

describe('createApp', () => {
  it('answers the health check', async () => {
    const response = await createApp({ migration: MIGRATED }).request(HEALTH_PATH);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('answers unknown paths with 404', async () => {
    const response = await createApp({ migration: MIGRATED }).request('/api/unknown');

    expect(response.status).toBe(404);
  });

  it('§10.4: health names the failed migration with 503', async () => {
    const response = await createApp({ migration: FAILED }).request(HEALTH_PATH);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      status: 'error',
      code: 'db.migration-failed',
      migration: '0002_synthetic',
      cause: 'SQLITE_ERROR',
    });
  });

  it('§1: serves the web app on the app port when a web folder is set', async () => {
    const webDir = await mkdtemp(join(tmpdir(), 'server-web-'));
    await writeFile(join(webDir, 'index.html'), '<title>synthetic</title>');

    const response = await createApp({ migration: MIGRATED, webDir }).request('/');

    expect(await response.text()).toBe('<title>synthetic</title>');
  });
});
