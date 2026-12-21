import {
  openDatabase,
  runMigrations,
  type Database,
  type MigrationOutcome,
} from '@taube-bot/platform/db';
import type { Clock } from '@taube-bot/platform/server-kit';
import { join } from 'node:path';

export interface DatabaseStart {
  /** `DATA` (spec §3.1). */
  readonly dataDir: string;
  readonly migrationsDir: string;
  readonly clock: Clock;
}

/** Opens `DATA/db/taube-bot.sqlite` and migrates it before the server takes requests (spec §10.4). */
export function startDatabase({ dataDir, migrationsDir, clock }: DatabaseStart): {
  db: Database;
  migration: MigrationOutcome;
} {
  const db = openDatabase(join(dataDir, 'db', 'taube-bot.sqlite'));
  const migration = runMigrations(db, {
    migrationsFolder: migrationsDir,
    backupDir: join(dataDir, 'backup'),
    now: () => clock.now(),
  });
  return { db, migration };
}
