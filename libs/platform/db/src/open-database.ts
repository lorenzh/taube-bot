import { Database as SqliteClient } from 'bun:sqlite';
import { drizzle, type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/** Drizzle client on `bun:sqlite`; `$client` is the raw connection. */
export type Database = BunSQLiteDatabase & { $client: SqliteClient };

/** How long a write waits for another connection's lock before it fails (backup, admin CLI). */
const BUSY_TIMEOUT_MS = 5000;

function configure(client: SqliteClient): Database {
  client.run(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
  client.run('PRAGMA foreign_keys = ON');
  return drizzle({ client });
}

/** Opens (and on the first start creates) the database file and its folder. */
export function openDatabase(file: string): Database {
  mkdirSync(dirname(file), { recursive: true });
  const client = new SqliteClient(file, { create: true });
  client.run('PRAGMA journal_mode = WAL');
  return configure(client);
}

/** A fresh database in memory, for tests. */
export function openMemoryDatabase(): Database {
  return configure(new SqliteClient(':memory:'));
}
