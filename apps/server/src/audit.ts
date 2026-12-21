import { createAuditRoutes, type AuditRoutesOptions } from '@taube-bot/audit/server-api';
import type { AuditLog } from '@taube-bot/audit/server-domain';
import type { Logger } from '@taube-bot/platform/server-kit';
import type { Hono, MiddlewareHandler } from 'hono';

export interface AuditStart {
  /** The one audit log of the server, which the vault writes to as well. */
  readonly audit: AuditLog;
  readonly hasSubagent?: AuditRoutesOptions['hasSubagent'];
  readonly logger: Logger;
  /** Session check in front of the routes: only the user reads the audit (spec §1.1). */
  readonly guard: MiddlewareHandler;
}

/** Wires the audit and closes vault runs that the last stop cut off (spec §2.4 step 6). */
export function startAudit({ audit, logger, guard, hasSubagent }: AuditStart): Hono {
  logger.info('audit runs marked interrupted', { count: audit.markInterruptedRuns().length });
  return createAuditRoutes({ audit, guard, hasSubagent });
}
