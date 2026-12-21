import { CreateAgentInput, UpdateAgentInput, type Agent } from '@taube-bot/agents/contracts';
import type { AgentsService } from '@taube-bot/agents/server-domain';
import { AgentId } from '@taube-bot/shared/contracts';
import { Hono, type MiddlewareHandler } from 'hono';
import { errorResponse } from './error-status';
import { readBody } from './read-body';

const CREATED = 201;
const NO_CONTENT = 204;

export interface AgentsRoutesOptions {
  readonly service: AgentsService;
  /** Runs before every route; the server passes the session check here. */
  readonly guard: MiddlewareHandler;
}

/** `/api/agents` (spec §9.1): list, get, create, change and delete agents. */
export function createAgentsRoutes({ service, guard }: AgentsRoutesOptions): Hono {
  const routes = new Hono();
  routes.use(guard);

  routes.get('/', (c) => c.json<Agent[]>(service.list()));

  routes.get('/:id', (c) => {
    const agent = service.get(AgentId.parse(c.req.param('id')));
    return agent.ok ? c.json<Agent>(agent.value) : errorResponse(c, agent.code);
  });

  routes.post('/', async (c) => {
    const input = await readBody(c, CreateAgentInput);
    if (!input.ok) return errorResponse(c, input.code);
    const agent = service.create(input.value);
    return agent.ok ? c.json<Agent>(agent.value, CREATED) : errorResponse(c, agent.code);
  });

  routes.patch('/:id', async (c) => {
    const input = await readBody(c, UpdateAgentInput);
    if (!input.ok) return errorResponse(c, input.code);
    const agent = service.update(AgentId.parse(c.req.param('id')), input.value);
    return agent.ok ? c.json<Agent>(agent.value) : errorResponse(c, agent.code);
  });

  routes.delete('/:id', async (c) => {
    const deleted = await service.delete(AgentId.parse(c.req.param('id')));
    return deleted.ok ? c.body(null, NO_CONTENT) : errorResponse(c, deleted.code);
  });

  return routes;
}
