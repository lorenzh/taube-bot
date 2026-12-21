import { afterEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from './open-database';

let dataDir: string | undefined;

afterEach(() => {
  if (dataDir !== undefined) rmSync(dataDir, { recursive: true, force: true });
});

describe('openDatabase', () => {
  it('§3.1: creates DATA/db on the first start and opens the file in WAL mode with foreign keys', () => {
    dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-db-'));

    const db = openDatabase(join(dataDir, 'db', 'taube-bot.sqlite'));

    const pragma = (name: string) => db.$client.query(`PRAGMA ${name}`).get();
    expect(pragma('journal_mode')).toEqual({ journal_mode: 'wal' });
    expect(pragma('foreign_keys')).toEqual({ foreign_keys: 1 });
    expect(pragma('busy_timeout')).toEqual({ timeout: 5000 });
    db.$client.close();
  });
});
