import { SQLiteError, type Database as SqliteClient } from 'bun:sqlite';
import { ok, type Err, type Ok } from '@taube-bot/shared/contracts';
import { DB_ERROR, type DbErrorCode } from '../error-codes.constants';
import type { Database } from '../open-database';
import { backUpBeforeMigration } from './backup';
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

export interface MigrationFailure extends Err<DbErrorCode> {
  /** Tag of the migration that failed. */
  readonly migration: string;
  /** SQLite error code, e.g. `SQLITE_ERROR`. */
  readonly cause: string;
  readonly backupFile: string;
}

export type MigrationOutcome = Ok<MigrationReport> | MigrationFailure;

// Same table and columns as Drizzle's own migrator, so either can continue the other's work.
const MIGRATIONS_TABLE = '__drizzle_migrations';
const CREATE_MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)`;
const FOREIGN_KEY_CAUSE = 'SQLITE_CONSTRAINT_FOREIGNKEY';

/** Thrown inside the transaction when a migration leaves rows that point to missing rows. */
class ForeignKeyViolation extends Error {}

function lastAppliedAt(client: SqliteClient): number | undefined {
  const table = client
    .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(MIGRATIONS_TABLE);
  if (table === null) return undefined;
  const last = client
    .query<{ created_at: number }, []>(
      `SELECT created_at FROM ${MIGRATIONS_TABLE} ORDER BY created_at DESC LIMIT 1`,
    )
    .get();
  return last === null ? undefined : Number(last.created_at);
}

function applyMigration(client: SqliteClient, migration: MigrationFile): void {
  for (const statement of migration.statements) client.run(statement);
  if (client.query('PRAGMA foreign_key_check').all().length > 0) throw new ForeignKeyViolation();
  client.run(`INSERT INTO ${MIGRATIONS_TABLE} (hash, created_at) VALUES (?, ?)`, [
    migration.hash,
    migration.when,
  ]);
}

function causeOf(error: unknown): string {
  if (error instanceof ForeignKeyViolation) return FOREIGN_KEY_CAUSE;
  if (error instanceof SQLiteError) return error.code ?? error.name;
  throw error;
}

function applyAll(
  client: SqliteClient,
  pending: readonly MigrationFile[],
  backupFile: string,
): MigrationOutcome {
  let current = '';
  // Table rebuilds drop and recreate tables that others refer to, and SQLite ignores
  // `PRAGMA foreign_keys` inside a transaction; so switch it off around the transaction
  // and check the keys after each migration instead (https://sqlite.org/lang_altertable.html).
  client.run('PRAGMA foreign_keys = OFF');
  try {
    client.transaction(() => {
      client.run(CREATE_MIGRATIONS_TABLE);
      for (const migration of pending) {
        current = migration.tag;
        applyMigration(client, migration);
      }
    })();
    return ok({ applied: pending.map(({ tag }) => tag), backupFile });
  } catch (error) {
    const cause = causeOf(error);
    return { ok: false, code: DB_ERROR.migrationFailed, migration: current, cause, backupFile };
  } finally {
    client.run('PRAGMA foreign_keys = ON');
  }
}

/**
 * Applies pending migrations at server start (spec §10.4, §14.2): first a copy of the
 * database with `VACUUM INTO`, then all pending migrations in one transaction. When one
 * fails, the transaction rolls back and the database stays as it was.
 */
export function runMigrations(db: Database, options: MigrationOptions): MigrationOutcome {
  const client = db.$client;
  const appliedAt = lastAppliedAt(client);
  const pending = readMigrationFiles(options.migrationsFolder).filter(
    ({ when }) => appliedAt === undefined || when > appliedAt,
  );
  if (pending.length === 0) return ok({ applied: [], backupFile: null });
  const backupFile = backUpBeforeMigration(client, options.backupDir, options.now());
  return applyAll(client, pending, backupFile);
}
