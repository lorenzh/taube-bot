import type { ErrorCatalog, ErrorCode } from '@taube-bot/shared/contracts';

export const DB_ERROR = {
  migrationFailed: 'db.migration-failed',
  backupFailed: 'db.backup-failed',
  migrationsUnreadable: 'db.migrations-unreadable',
} as const satisfies ErrorCatalog<'db'>;

export type DbErrorCode = ErrorCode<typeof DB_ERROR>;
