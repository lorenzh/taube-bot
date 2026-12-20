import type { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** `2026-12-20T10:15:30.123Z` → `20261220T101530Z`: ISO 8601 basic format, safe in file names. */
function compactUtc(time: Date): string {
  return time.toISOString().replace(/\.\d+/, '').replaceAll(/[-:]/g, '');
}

/** Copies the database to `<backupDir>/pre-migration-<UTC time>.sqlite` and returns the path. */
export function backUpBeforeMigration(client: Database, backupDir: string, now: Date): string {
  mkdirSync(backupDir, { recursive: true });
  const file = join(backupDir, `pre-migration-${compactUtc(now)}.sqlite`);
  client.run('VACUUM INTO ?', [file]);
  return file;
}
