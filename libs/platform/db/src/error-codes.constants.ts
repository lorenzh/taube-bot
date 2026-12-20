import type { ErrorCatalog, ErrorCode } from '@taube-bot/shared/contracts';

export const DB_ERROR = {
  migrationFailed: 'db.migration-failed',
} as const satisfies ErrorCatalog<'db'>;

export type DbErrorCode = ErrorCode<typeof DB_ERROR>;
