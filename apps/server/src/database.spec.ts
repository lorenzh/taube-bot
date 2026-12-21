import { afterEach, describe, expect, it } from 'bun:test';
import { loadConfig, systemClock } from '@taube-bot/platform/server-kit';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startDatabase } from './database';

let dataDir: string | undefined;

afterEach(() => {
  if (dataDir !== undefined) rmSync(dataDir, { recursive: true, force: true });
});

describe('startDatabase', () => {
  it('§10.4: builds an empty database in DATA/db from the checked-in migrations', () => {
    dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-server-'));
    const config = loadConfig({ TAUBE_BOT_DATA: dataDir });
    if (!config.ok) throw new Error(config.issues.join('\n'));

    const { db, migration } = startDatabase({ ...config.value, clock: systemClock });

    expect(migration.ok).toBe(true);
    expect(existsSync(join(dataDir, 'db', 'taube-bot.sqlite'))).toBe(true);
    db.$client.close();
  });
});
