import { createAuditRoutes } from '@taube-bot/audit/server-api';
import { createAuditRepository } from '@taube-bot/audit/server-data';
import { createAuditLog } from '@taube-bot/audit/server-domain';
import type { Database } from '@taube-bot/platform/db';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import type { Hono, MiddlewareHandler } from 'hono';

export interface AuditStart {
  readonly db: Database;
  readonly clock: Clock;
  readonly logger: Logger;
  /** Session check in front of the routes: only the user reads the audit (spec §1.1). */
  readonly guard: MiddlewareHandler;
}

/** Wires the audit and closes vault runs that the last stop cut off (spec §2.4 step 6). */
export function startAudit({ db, clock, logger, guard }: AuditStart): Hono {
  const audit = createAuditLog({ repository: createAuditRepository(db), clock });
  logger.info('audit runs marked interrupted', { count: audit.markInterruptedRuns().length });
  return createAuditRoutes({ audit, guard });
}
