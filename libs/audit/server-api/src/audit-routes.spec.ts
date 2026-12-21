import { describe, expect, it } from 'bun:test';
import { AuditListQuery, AuditPage } from '@taube-bot/audit/contracts';
import { Hono, type MiddlewareHandler } from 'hono';
import { AUDIT_API_PATH, createAuditRoutes } from './audit-routes';

const UNAUTHORIZED = 401;

const allowAll: MiddlewareHandler = async (_c, next) => next();
const denyAll: MiddlewareHandler = async (c) => c.json({ code: 'auth.no-session' }, UNAUTHORIZED);

const PAGE: AuditPage = { events: [], nextCursor: null };

/** The app API with the audit routes; `queries` collects what the domain was asked. */
function serve(guard: MiddlewareHandler = allowAll) {
  const queries: AuditListQuery[] = [];
  const list = (query: AuditListQuery): AuditPage => {
    queries.push(query);
    return PAGE;
  };
  const app = new Hono();
  app.route(AUDIT_API_PATH, createAuditRoutes({ audit: { list }, guard }));
  return { app, queries };
}

describe('GET /api/audit', () => {
  it('§6: passes the filters of the app to the audit and answers with the page', async () => {
    const { app, queries } = serve();

    const response = await app.request(
      `${AUDIT_API_PATH}?agentId=research&type=run-started&cursor=42&limit=20`,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(PAGE);
    expect(queries).toEqual([
      AuditListQuery.parse({ agentId: 'research', type: 'run-started', cursor: '42', limit: 20 }),
    ]);
  });

  it('rejects a filter with an unknown event type', async () => {
    const response = await serve().app.request(`${AUDIT_API_PATH}?type=value-read`);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: 'shared.invalid-input' });
  });

  it('§1.1: answers with the guard when the caller may not read the audit', async () => {
    const { app, queries } = serve(denyAll);

    const response = await app.request(AUDIT_API_PATH);

    expect(response.status).toBe(UNAUTHORIZED);
    expect(queries).toEqual([]);
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])(
    '§6: has no %s route to change or delete events',
    async (method) => {
      const response = await serve().app.request(AUDIT_API_PATH, { method });

      expect(response.status).toBe(404);
    },
  );
});

it('§6: a reported session links to a sub-agent only for the owning agent', async () => {
  const events = AuditPage.parse({
    nextCursor: null,
    events: ['research', 'other'].map((agentId, id) => ({
      id: id + 1,
      type: 'run-interrupted',
      at: '2026-03-01T10:00:00.000Z',
      actor: agentId,
      agentId,
      vaultEntryId: null,
      taubeSessionId: 'child',
      link: { kind: 'turn', turnId: 'parent' },
      payload: { runId: 'sample-run' },
    })),
  });
  const app = createAuditRoutes({
    audit: { list: () => events },
    guard: allowAll,
    hasSubagent: (agent, id) => agent === 'research' && id === 'child',
  });
  const response = await app.request('/');
  expect(await response.json()).toMatchObject({
    events: [
      { link: { kind: 'subagent', taubeSessionId: 'child' } },
      { link: { kind: 'turn', turnId: 'parent' } },
    ],
  });
});
