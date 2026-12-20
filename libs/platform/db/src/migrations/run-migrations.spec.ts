import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { openDatabase } from '../open-database';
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
});

afterEach(() => removeTestData(data));

describe('runMigrations', () => {
  it('§10.4: builds an empty database with all migrations', () => {
    const outcome = migrate(data, 'current');

    expect(outcome).toEqual({
      ok: true,
      value: {
        applied: ['0000_release_1', '0001_current'],
        backupFile: join(data.backupDir, BACKUP_NAME),
      },
    });
    data.db.$client.run('INSERT INTO notes (id, body) VALUES (1, NULL)');
    expect(dump(data).notes).toEqual([{ id: 1, body: null }]);
  });

  it('§10.4: migrates a database of the last release and keeps its data readable', () => {
    seedRelease1(data);

    const outcome = migrate(data, 'current');

    expect(outcome.ok && outcome.value.applied).toEqual(['0001_current']);
    expect(dump(data).notes).toEqual([{ id: 1, body: 'synthetic note' }]);
    expect(dump(data).tags).toEqual([{ id: 1, note_id: 1, label: 'synthetic tag' }]);
    expect(data.db.$client.query('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
  });

  it('§14.2: backs up the database to pre-migration-<UTC time>.sqlite before it migrates', () => {
    seedRelease1(data);

    migrate(data, 'current');

    const backup = openDatabase(join(data.backupDir, BACKUP_NAME));
    const backupDump = dump({ ...data, db: backup });
    expect(backupDump.notes).toEqual([{ id: 1, body: 'synthetic note' }]);
    expect(backupDump.migrations).toHaveLength(1);
    backup.$client.close();
  });

  it('§10.4: applies nothing and writes no backup when no migration is pending', () => {
    migrate(data, 'current');
    rmSync(data.backupDir, { recursive: true });

    const outcome = migrate(data, 'current');

    expect(outcome).toEqual({ ok: true, value: { applied: [], backupFile: null } });
    expect(existsSync(data.backupDir)).toBe(false);
  });

  it('§10.4: applies a migration that was generated before one that is already applied', () => {
    seedRelease1(data);
    migrate(data, 'ordered-late');

    const outcome = migrate(data, 'out-of-order');

    expect(outcome.ok && outcome.value.applied).toEqual(['0001_early']);
    expect(dump(data).migrations).toHaveLength(3);
  });

  it('§10.4: pre-existing rows without their parent do not block a migration', () => {
    seedRelease1(data);
    data.db.$client.run('PRAGMA foreign_keys = OFF');
    data.db.$client.run("INSERT INTO note_tags (id, note_id, label) VALUES (2, 99, 'orphan')");
    data.db.$client.run('PRAGMA foreign_keys = ON');

    const outcome = migrate(data, 'current');

    expect(outcome.ok && outcome.value.applied).toEqual(['0001_current']);
  });
});
