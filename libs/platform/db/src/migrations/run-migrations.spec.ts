import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DB_ERROR } from '../error-codes.constants';
import { openDatabase, type Database } from '../open-database';
import { runMigrations } from './run-migrations';

// Synthetic migrations. drizzle-kit generated `release-1` and `current` from fixtures/schema-*:
//   bun drizzle-kit generate --dialect sqlite --schema libs/platform/db/fixtures/schema-release-1 \
//     --out libs/platform/db/fixtures/migrations/current --name release_1
// then copied `current` to `release-1` and ran it again with schema-current and --name current.
// `broken` and `dangling` add one hand-written migration each.
const FIXTURES = join(import.meta.dir, '../../fixtures/migrations');
const NOW = new Date('2026-12-20T10:15:30.123Z');
const BACKUP_NAME = 'pre-migration-20261220T101530Z.sqlite';

let dataDir: string;
let db: Database;

const backupDir = () => join(dataDir, 'backup');
const migrate = (folder: string, target: Database = db) =>
  runMigrations(target, {
    migrationsFolder: join(FIXTURES, folder),
    backupDir: backupDir(),
    now: () => NOW,
  });

/** Schema and rows, to compare a database before and after a run. */
function dump(target: Database) {
  const client = target.$client;
  return {
    schema: client.query('SELECT type, name, sql FROM sqlite_master ORDER BY name').all(),
    notes: client.query('SELECT * FROM notes ORDER BY id').all(),
    tags: client.query('SELECT * FROM note_tags ORDER BY id').all(),
  };
}

function seedRelease1() {
  expect(migrate('release-1').ok).toBe(true);
  db.$client.run("INSERT INTO notes (id, body) VALUES (1, 'synthetic note')");
  db.$client.run("INSERT INTO note_tags (id, note_id, label) VALUES (1, 1, 'synthetic tag')");
  rmSync(backupDir(), { recursive: true, force: true });
}

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-db-'));
  db = openDatabase(join(dataDir, 'db', 'taube-bot.sqlite'));
});

afterEach(() => {
  db.$client.close();
  rmSync(dataDir, { recursive: true, force: true });
});

describe('runMigrations', () => {
  it('§10.4: builds an empty database with all migrations', () => {
    const outcome = migrate('current');

    expect(outcome).toEqual({
      ok: true,
      value: {
        applied: ['0000_release_1', '0001_current'],
        backupFile: join(backupDir(), BACKUP_NAME),
      },
    });
    db.$client.run('INSERT INTO notes (id, body) VALUES (1, NULL)');
    expect(dump(db).notes).toEqual([{ id: 1, body: null }]);
  });

  it('§10.4: migrates a database of the last release and keeps its data readable', () => {
    seedRelease1();

    const outcome = migrate('current');

    expect(outcome.ok && outcome.value.applied).toEqual(['0001_current']);
    expect(dump(db).notes).toEqual([{ id: 1, body: 'synthetic note' }]);
    expect(dump(db).tags).toEqual([{ id: 1, note_id: 1, label: 'synthetic tag' }]);
    expect(db.$client.query('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
  });

  it('§14.2: backs up the database to pre-migration-<UTC time>.sqlite before it migrates', () => {
    seedRelease1();

    migrate('current');

    const backup = openDatabase(join(backupDir(), BACKUP_NAME));
    expect(dump(backup).notes).toEqual([{ id: 1, body: 'synthetic note' }]);
    expect(
      backup.$client.query('SELECT count(*) AS applied FROM __drizzle_migrations').get(),
    ).toEqual({
      applied: 1,
    });
    backup.$client.close();
  });

  it('§10.4: applies nothing and writes no backup when no migration is pending', () => {
    migrate('current');
    rmSync(backupDir(), { recursive: true });

    const outcome = migrate('current');

    expect(outcome).toEqual({ ok: true, value: { applied: [], backupFile: null } });
    expect(existsSync(backupDir())).toBe(false);
  });

  it('§10.4: a broken migration leaves the database unchanged, keeps the backup and names the migration', () => {
    seedRelease1();
    const before = dump(db);

    const outcome = migrate('broken');

    expect(outcome).toEqual({
      ok: false,
      code: DB_ERROR.migrationFailed,
      migration: '0002_broken',
      cause: 'SQLITE_ERROR',
      backupFile: join(backupDir(), BACKUP_NAME),
    });
    expect(dump(db)).toEqual(before);
    expect(readdirSync(backupDir())).toEqual([BACKUP_NAME]);
  });

  it('§10.4: a migration that leaves rows pointing to deleted rows is rolled back', () => {
    seedRelease1();
    const before = dump(db);

    const outcome = migrate('dangling');

    expect(outcome).toMatchObject({
      ok: false,
      migration: '0001_dangling',
      cause: 'SQLITE_CONSTRAINT_FOREIGNKEY',
    });
    expect(dump(db)).toEqual(before);
  });
});
