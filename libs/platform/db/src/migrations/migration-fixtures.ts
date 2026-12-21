// Helpers for the migration tests; not part of the public API.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase, type Database } from '../open-database';
import { runMigrations } from './run-migrations';

// Synthetic migrations. drizzle-kit generated `release-1` and `current` from fixtures/schema-*:
//   bun drizzle-kit generate --dialect sqlite --schema libs/platform/db/fixtures/schema-release-1 \
//     --out libs/platform/db/fixtures/migrations/current --name release_1
// then copied `current` to `release-1` and ran it again with schema-current and --name current.
// `broken`, `dangling`, `ordered-late` and `out-of-order` add hand-written migrations.
export const FIXTURES = join(import.meta.dir, '../../fixtures/migrations');
export const NOW = new Date('2026-12-20T10:15:30.123Z');
export const BACKUP_NAME = 'pre-migration-20261220T101530123Z.sqlite';

/** A database file in a fresh `DATA` folder. */
export interface TestData {
  readonly dataDir: string;
  readonly backupDir: string;
  readonly db: Database;
}

export function createTestData(): TestData {
  const dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-db-'));
  const db = openDatabase(join(dataDir, 'db', 'taube-bot.sqlite'));
  return { dataDir, backupDir: join(dataDir, 'backup'), db };
}

export function removeTestData({ dataDir, db }: TestData): void {
  db.$client.close();
  rmSync(dataDir, { recursive: true, force: true });
}

export function migrate({ db, backupDir }: TestData, folder: string) {
  return runMigrations(db, { migrationsFolder: join(FIXTURES, folder), backupDir, now: () => NOW });
}

/** Schema, rows and migration bookkeeping, to compare a database before and after a run. */
export function dump({ db }: TestData) {
  const client = db.$client;
  return {
    schema: client.query('SELECT type, name, sql FROM sqlite_master ORDER BY name').all(),
    notes: client.query('SELECT * FROM notes ORDER BY id').all(),
    tags: client.query('SELECT * FROM note_tags ORDER BY id').all(),
    migrations: client.query('SELECT hash, created_at FROM __drizzle_migrations ORDER BY id').all(),
  };
}

/** A database at the state of the synthetic last release, with one note and one tag. */
export function seedRelease1(data: TestData): void {
  if (!migrate(data, 'release-1').ok) throw new Error('release-1 fixture did not apply');
  data.db.$client.run("INSERT INTO notes (id, body) VALUES (1, 'synthetic note')");
  data.db.$client.run("INSERT INTO note_tags (id, note_id, label) VALUES (1, 1, 'synthetic tag')");
  rmSync(data.backupDir, { recursive: true, force: true });
}
