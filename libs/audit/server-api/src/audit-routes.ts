import { AuditListQuery, type AuditPage } from '@taube-bot/audit/contracts';
import type { AuditLog } from '@taube-bot/audit/server-domain';
import {
  parseInput,
  type SharedErrorCode,
  type AgentId,
  type TaubeSessionId,
} from '@taube-bot/shared/contracts';
import { Hono, type MiddlewareHandler } from 'hono';

/** Where the app API mounts the routes: `app.route(AUDIT_API_PATH, createAuditRoutes(…))`. */
export const AUDIT_API_PATH = '/api/audit';

const BAD_REQUEST = 400;

export interface AuditRoutesOptions {
  readonly hasSubagent?: ((agent: AgentId, id: TaubeSessionId) => boolean) | undefined;
  readonly audit: Pick<AuditLog, 'list'>;
  /**
   * Runs before every audit route and answers itself when the caller may not read the
   * audit. Only the logged-in user may (spec §1.1): pass the session check of the auth
   * domain (`requireSession`). The agent API never mounts these routes.
   */
  readonly guard: MiddlewareHandler;
}

/** Read-only by design: the audit has no route that changes or deletes events (spec §6). */
export function createAuditRoutes({ audit, guard, hasSubagent }: AuditRoutesOptions): Hono {
  const routes = new Hono();
  routes.use('*', guard);
  routes.get('/', (c) => {
    const query = parseInput(AuditListQuery, c.req.query());
    if (!query.ok) return c.json<{ code: SharedErrorCode }>({ code: query.code }, BAD_REQUEST);
    const page = audit.list(query.value);
    const events = page.events.map((row) => {
      if (row.type === 'unknown' || !row.agentId || !row.taubeSessionId) return row;
      if (!hasSubagent?.(row.agentId, row.taubeSessionId)) return row;
      return { ...row, link: { kind: 'subagent' as const, taubeSessionId: row.taubeSessionId } };
    });
    c.header('Cache-Control', 'no-store');
    return c.json<AuditPage>({ ...page, events });
  });
  return routes;
}
