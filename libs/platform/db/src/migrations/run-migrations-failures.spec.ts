import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { Database as SqliteClient } from 'bun:sqlite';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DB_ERROR } from '../error-codes.constants';
import {
  BACKUP_NAME,
  createTestData,
  dump,
  migrate,
  removeTestData,
  seedRelease1,
  type TestData,
} from './migration-fixtures';

let data: TestData;

beforeEach(() => {
  data = createTestData();
  seedRelease1(data);
});

afterEach(() => removeTestData(data));

describe('runMigrations when it fails', () => {
  it('§10.4: a broken migration leaves the database unchanged, keeps the backup and names the migration', () => {
    const before = dump(data);

    const outcome = migrate(data, 'broken');

    expect(outcome).toEqual({
      ok: false,
      code: DB_ERROR.migrationFailed,
      migration: '0002_broken',
      cause: 'SQLITE_ERROR',
      backupFile: join(data.backupDir, BACKUP_NAME),
    });
    expect(dump(data)).toEqual(before);
    expect(readdirSync(data.backupDir)).toEqual([BACKUP_NAME]);
  });

  it('§10.4: a migration that leaves rows pointing to deleted rows is rolled back', () => {
    const before = dump(data);

    const outcome = migrate(data, 'dangling');

    expect(outcome).toMatchObject({
      ok: false,
      migration: '0001_dangling',
      cause: 'SQLITE_CONSTRAINT_FOREIGNKEY',
    });
    expect(dump(data)).toEqual(before);
  });

  it('§14.2: a second start at the same millisecond keeps the first backup', () => {
    migrate(data, 'broken');

    const outcome = migrate(data, 'broken');

    const second = BACKUP_NAME.replace('.sqlite', '-1.sqlite');
    expect(outcome).toMatchObject({ backupFile: join(data.backupDir, second) });
    expect(readdirSync(data.backupDir).sort()).toEqual([BACKUP_NAME, second].sort());
  });

  it('§10.4: a failed backup migrates nothing and is reported', () => {
    writeFileSync(data.backupDir, 'a file where the backup folder belongs');
    const before = dump(data);

    const outcome = migrate(data, 'current');

    expect(outcome).toMatchObject({
      ok: false,
      code: DB_ERROR.backupFailed,
      migration: '(backup)',
    });
    expect(dump(data)).toEqual(before);
  });

  it('§10.4: an unreadable migrations folder is reported', () => {
    const outcome = migrate(data, 'missing');

    expect(outcome).toEqual({
      ok: false,
      code: DB_ERROR.migrationsUnreadable,
      migration: '(read)',
      cause: 'ENOENT',
      backupFile: null,
    });
  });

  it('§10.4: a database locked by another connection is reported as a setup failure', () => {
    data.db.$client.run('PRAGMA busy_timeout = 0');
    const other = new SqliteClient(data.db.$client.filename);
    other.run('BEGIN IMMEDIATE');
    const before = dump(data);

    const outcome = migrate(data, 'current');

    other.run('ROLLBACK');
    other.close();
    expect(outcome).toMatchObject({ ok: false, migration: '(setup)', cause: 'SQLITE_BUSY' });
    expect(dump(data)).toEqual(before);
  });
});
