import { createAuditRepository } from '@taube-bot/audit/server-data';
import type { Database } from '@taube-bot/platform/db';
import type { Clock } from '@taube-bot/platform/server-kit';
import { createAuditLog, type AuditLog } from './audit-log';

export interface OpenAuditLogOptions {
  /** A migrated database. */
  readonly db: Database;
  readonly clock: Clock;
}

/**
 * The audit on the server's database. Other domains write through it inside their own
 * transactions on the same connection, so a refused event rolls their change back too.
 */
export function openAuditLog({ db, clock }: OpenAuditLogOptions): AuditLog {
  return createAuditLog({ repository: createAuditRepository(db), clock });
}
