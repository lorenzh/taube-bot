import type { Database } from 'bun:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

/** `2026-12-20T10:15:30.123Z` → `20261220T101530123Z`: ISO 8601 basic format, safe in file names. */
function compactUtc(time: Date): string {
  return time.toISOString().replaceAll(/[-:.]/g, '');
}

/** `VACUUM INTO` fails on an existing file, so a second start in the same ms gets `-1`, `-2`, … */
function unusedFile(backupDir: string, stamp: string): string {
  for (let attempt = 0; ; attempt += 1) {
    const suffix = attempt === 0 ? '' : `-${attempt}`;
    const file = join(backupDir, `pre-migration-${stamp}${suffix}.sqlite`);
    if (!existsSync(file)) return file;
  }
}

/** Copies the database to `<backupDir>/pre-migration-<UTC time>.sqlite` and returns the path. */
export function backUpBeforeMigration(client: Database, backupDir: string, now: Date): string {
  mkdirSync(backupDir, { recursive: true });
  const file = unusedFile(backupDir, compactUtc(now));
  client.run('VACUUM INTO ?', [file]);
  return file;
}
