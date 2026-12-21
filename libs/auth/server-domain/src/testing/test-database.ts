// Test helper; not part of the public API.
import { openMemoryDatabase, type Database } from '@taube-bot/platform/db';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';

/** `migrations/` of the repository, seen from this file. */
export const REPO_MIGRATIONS = join(import.meta.dir, '../../../../../migrations');

/** A fresh database in memory with every checked-in migration. */
export function createTestDatabase(): Database {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: REPO_MIGRATIONS });
  return db;
}
