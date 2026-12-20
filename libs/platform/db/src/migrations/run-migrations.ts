import type { Database as SqliteClient } from 'bun:sqlite';
import { ok, type Ok } from '@taube-bot/shared/contracts';
import { DB_ERROR } from '../error-codes.constants';
import type { Database } from '../open-database';
import { backUpBeforeMigration } from './backup';
import {
  attempt,
  ForeignKeyViolation,
  MIGRATION_STEP,
  migrationFailure,
  type MigrationFailure,
} from './migration-failure';
import { readMigrationFiles, type MigrationFile } from './migration-files';

export interface MigrationOptions {
  /** Folder that `drizzle-kit generate` writes: `<tag>.sql` files and `meta/_journal.json`. */
  readonly migrationsFolder: string;
  /** `DATA/backup` (spec §3.1). */
  readonly backupDir: string;
  readonly now: () => Date;
}

export interface MigrationReport {
  /** Tags of the migrations this run applied, in order. */
  readonly applied: readonly string[];
  /** The pre-migration copy, or `null` when nothing was pending. */
  readonly backupFile: string | null;
}

export type MigrationOutcome = Ok<MigrationReport> | MigrationFailure;

// Same table, columns and rows as Drizzle's own migrator, so either can continue the other's work.
const MIGRATIONS_TABLE = '__drizzle_migrations';
const CREATE_MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)`;

/**
 * Hashes of the applied migrations. Pending means "hash not applied", not "newer than the
 * last one": a migration generated earlier on another branch may be merged later.
 */
function appliedHashes(client: SqliteClient): Set<string> {
  const table = client
    .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(MIGRATIONS_TABLE);
  if (table === null) return new Set();
  const rows = client.query<{ hash: string }, []>(`SELECT hash FROM ${MIGRATIONS_TABLE}`).all();
  return new Set(rows.map(({ hash }) => hash));
}

/** Rows whose parent row is missing, one string each, to compare before and after. */
function foreignKeyViolations(client: SqliteClient): Set<string> {
  return new Set(
    client
      .query('PRAGMA foreign_key_check')
      .all()
      .map((row) => JSON.stringify(row)),
  );
}

/** Fails only on violations the migration added, so old orphan rows do not block every update. */
function applyMigration(
  client: SqliteClient,
  migration: MigrationFile,
  knownViolations: ReadonlySet<string>,
): void {
  for (const statement of migration.statements) client.run(statement);
  const violations = [...foreignKeyViolations(client)];
  if (violations.some((violation) => !knownViolations.has(violation))) {
    throw new ForeignKeyViolation();
  }
  client.run(`INSERT INTO ${MIGRATIONS_TABLE} (hash, created_at) VALUES (?, ?)`, [
    migration.hash,
    migration.when,
  ]);
}

function applyAll(
  client: SqliteClient,
  pending: readonly MigrationFile[],
  backupFile: string,
): MigrationOutcome {
  let step: string = MIGRATION_STEP.setup;
  // Table rebuilds drop and recreate tables that others refer to, and SQLite ignores
  // `PRAGMA foreign_keys` inside a transaction; so switch it off around the transaction
  // and check the keys after each migration instead (https://sqlite.org/lang_altertable.html).
  client.run('PRAGMA foreign_keys = OFF');
  try {
    client
      .transaction(() => {
        client.run(CREATE_MIGRATIONS_TABLE);
        const knownViolations = foreignKeyViolations(client);
        for (const migration of pending) {
          step = migration.tag;
          applyMigration(client, migration, knownViolations);
        }
        step = MIGRATION_STEP.commit;
      })
      .immediate();
    return ok({ applied: pending.map(({ tag }) => tag), backupFile });
  } catch (error) {
    return migrationFailure(DB_ERROR.migrationFailed, step, error, backupFile);
  } finally {
    client.run('PRAGMA foreign_keys = ON');
  }
}

/**
 * Applies pending migrations at server start (spec §10.4, §14.2): first a copy of the
 * database with `VACUUM INTO`, then all pending migrations in journal order in one
 * transaction. When one fails, the transaction rolls back and the database stays as it
 * was. Every failure comes back as a result, so the server can report it on `/api/health`.
 */
export function runMigrations(db: Database, options: MigrationOptions): MigrationOutcome {
  const client = db.$client;
  const files = attempt(() => readMigrationFiles(options.migrationsFolder));
  if (!files.ok) {
    return migrationFailure(DB_ERROR.migrationsUnreadable, MIGRATION_STEP.read, files.error, null);
  }
  const applied = appliedHashes(client);
  const pending = files.value.filter(({ hash }) => !applied.has(hash));
  if (pending.length === 0) return ok({ applied: [], backupFile: null });
  const backup = attempt(() => backUpBeforeMigration(client, options.backupDir, options.now()));
  if (!backup.ok) {
    return migrationFailure(DB_ERROR.backupFailed, MIGRATION_STEP.backup, backup.error, null);
  }
  return applyAll(client, pending, backup.value);
}
