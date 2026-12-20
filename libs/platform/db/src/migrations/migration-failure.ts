import type { Err } from '@taube-bot/shared/contracts';
import type { DbErrorCode } from '../error-codes.constants';

/** Names a failure reports in place of a migration tag when no migration was running. */
export const MIGRATION_STEP = {
  read: '(read)',
  backup: '(backup)',
  setup: '(setup)',
  commit: '(commit)',
} as const;

export interface MigrationFailure extends Err<DbErrorCode> {
  /** Tag of the failed migration, or a `MIGRATION_STEP` outside of one. */
  readonly migration: string;
  /** Error code such as `SQLITE_ERROR` or `ENOENT`, else the error's name. */
  readonly cause: string;
  /** The pre-migration copy, or `null` when none was written. */
  readonly backupFile: string | null;
}

const FOREIGN_KEY_CAUSE = 'SQLITE_CONSTRAINT_FOREIGNKEY';

/** Thrown inside the transaction when a migration adds rows that point to missing rows. */
export class ForeignKeyViolation extends Error {}

function causeOf(error: unknown): string {
  if (error instanceof ForeignKeyViolation) return FOREIGN_KEY_CAUSE;
  if (!(error instanceof Error)) return String(error);
  return 'code' in error && typeof error.code === 'string' ? error.code : error.name;
}

export function migrationFailure(
  code: DbErrorCode,
  migration: string,
  error: unknown,
  backupFile: string | null,
): MigrationFailure {
  return { ok: false, code, migration, cause: causeOf(error), backupFile };
}

/** Runs a step that throws on failure and returns its value or the error. */
export function attempt<Value>(
  step: () => Value,
): { ok: true; value: Value } | { ok: false; error: unknown } {
  try {
    return { ok: true, value: step() };
  } catch (error) {
    return { ok: false, error };
  }
}
