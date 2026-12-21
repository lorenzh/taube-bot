import { openMemoryDatabase, type Database } from '@taube-bot/platform/db';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';

const MIGRATIONS = join(import.meta.dir, '../../../../../migrations');

/** For tests: a database in memory with every checked-in migration applied. */
export function openMigratedTestDatabase(): Database {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: MIGRATIONS });
  return db;
}
