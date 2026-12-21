import { GlobalFiles, ProposalDecision, TAUBE_AGENT_ID } from '@taube-bot/agents/contracts';
import {
  openProposals,
  type AgentsService,
  type Decision,
  type Proposals,
} from '@taube-bot/agents/server-domain';
import { USER_ACTOR } from '@taube-bot/audit/contracts';
import type { AuditLog } from '@taube-bot/audit/server-domain';
import type { Database } from '@taube-bot/platform/db';
import type { Clock } from '@taube-bot/platform/server-kit';
import { AgentId } from '@taube-bot/shared/contracts';
import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';

interface Options {
  db: Database;
  agents: AgentsService;
  clock: Clock;
  audit: AuditLog;
  guard: MiddlewareHandler;
  notice(line: string): void;
  notify(event: { kind: 'proposal'; agentId: AgentId; agentName: string }): void;
}

function record(audit: AuditLog, { id, change, decision }: Decision) {
  const result = audit.append({
    actor: USER_ACTOR,
    type: 'proposal',
    agentId: 'agentId' in change ? change.agentId : AgentId.parse(TAUBE_AGENT_ID),
    vaultEntryId: null,
    taubeSessionId: null,
    link: null,
    payload: { proposalId: id, action: change.action, content: JSON.stringify(change), decision },
  });
  if (!result.ok) throw Error('Could not audit proposal decision');
}

function appRoutes(service: Proposals, guard: MiddlewareHandler) {
  const routes = new Hono();
  routes.use(guard);
  routes.use(async (c, next) => {
    await next();
    c.res.headers.set('Cache-Control', 'no-store');
  });
  routes.get('/', (c) => {
    const offset = c.req.query('offset') ?? '0';
    if (!/^\d{1,9}$/.test(offset)) return c.body(null, 400);
    return c.json(service.list(Number(offset)));
  });
  routes.post('/:id/:decision', async (c) => {
    const id = c.req.param('id');
    const decision = ProposalDecision.safeParse(c.req.param('decision'));
    if (!/^[1-9]\d{0,14}$/.test(id) || !decision.success) return c.body(null, 400);
    const saved = await service.decide(Number(id), decision.data);
    return c.json({ saved }, saved ? 200 : 409);
  });
  routes.get('/global', (c) => c.json(service.globals()));
  routes.put('/global', bodyLimit({ maxSize: 256 * 1024 }), async (c) => {
    const value = GlobalFiles.safeParse(await c.req.json().catch(() => null));
    if (!value.success) return c.body(null, 400);
    service.save(value.data);
    return c.json(service.globals());
  });
  return routes;
}
export function startProposals(options: Options) {
  const proposals = openProposals({
    ...options,
    notify: (agentName) =>
      options.notify({ kind: 'proposal', agentId: AgentId.parse(TAUBE_AGENT_ID), agentName }),
    record: (decision) => {
      record(options.audit, decision);
      options.notice(decision.line);
    },
  });
  return { proposals, routes: appRoutes(proposals, options.guard) };
}
