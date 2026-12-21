import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as z from 'zod';

/** One migration of the folder that `drizzle-kit generate` writes. */
export interface MigrationFile {
  /** File name without `.sql`, e.g. `0003_add_routines`. */
  readonly tag: string;
  /** Creation time in ms; Drizzle's bookkeeping orders migrations by it. */
  readonly when: number;
  /** SHA-256 of the file, stored like Drizzle's own migrator stores it. */
  readonly hash: string;
  readonly statements: readonly string[];
}

const BREAKPOINT = '--> statement-breakpoint';

const journalSchema = z.object({
  entries: z.array(z.object({ tag: z.string(), when: z.number() })),
});

function readMigration(folder: string, tag: string, when: number): MigrationFile {
  const sql = readFileSync(join(folder, `${tag}.sql`), 'utf8');
  return {
    tag,
    when,
    hash: new Bun.CryptoHasher('sha256').update(sql).digest('hex'),
    statements: sql.split(BREAKPOINT).filter((statement) => statement.trim() !== ''),
  };
}

/** Migrations of a folder in journal order. */
export function readMigrationFiles(folder: string): MigrationFile[] {
  const journal = journalSchema.parse(
    JSON.parse(readFileSync(join(folder, 'meta', '_journal.json'), 'utf8')),
  );
  return journal.entries.map(({ tag, when }) => readMigration(folder, tag, when));
}
