import {
  CreateAgentInput,
  UpdateAgentInput,
  type Agent,
  type SubagentTarget,
} from '@taube-bot/agents/contracts';
import type { AgentsService } from '@taube-bot/agents/server-domain';
import { AgentId, SHARED_ERROR } from '@taube-bot/shared/contracts';
import { Hono, type MiddlewareHandler } from 'hono';
import { errorResponse } from './error-status';
import { readBody } from './read-body';

const CREATED = 201;
const NO_CONTENT = 204;

export interface AgentsRoutesOptions {
  readonly targets?: (() => SubagentTarget[]) | undefined;
  readonly service: AgentsService;
  /** Runs before every route; the server passes the session check here. */
  readonly guard: MiddlewareHandler;
}

function advertised(
  options: AgentsRoutesOptions['targets'],
  input: UpdateAgentInput,
  backend: Agent['backend'],
) {
  if (!input.model && !input.effort) return true;
  const target = options?.().find((item) => item.target === backend);
  return (
    !!target &&
    (!input.model || target.models.includes(input.model)) &&
    (!input.effort || target.efforts.includes(input.effort))
  );
}

/** `/api/agents` (spec §9.1): list, get, create, change and delete agents. */
export function createAgentsRoutes({ service, guard, targets }: AgentsRoutesOptions): Hono {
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
    if (!advertised(targets, input.value, input.value.backend))
      return errorResponse(c, SHARED_ERROR.invalidInput);
    const agent = service.create(input.value);
    return agent.ok ? c.json<Agent>(agent.value, CREATED) : errorResponse(c, agent.code);
  });

  routes.patch('/:id', async (c) => {
    const input = await readBody(c, UpdateAgentInput);
    if (!input.ok) return errorResponse(c, input.code);
    const id = AgentId.parse(c.req.param('id'));
    const current = service.get(id);
    if (!current.ok) return errorResponse(c, current.code);
    if (!advertised(targets, input.value, input.value.backend ?? current.value.backend)) {
      return errorResponse(c, SHARED_ERROR.invalidInput);
    }
    const agent = service.update(id, input.value);
    return agent.ok ? c.json<Agent>(agent.value) : errorResponse(c, agent.code);
  });

  routes.delete('/:id', async (c) => {
    const deleted = await service.delete(AgentId.parse(c.req.param('id')));
    return deleted.ok ? c.body(null, NO_CONTENT) : errorResponse(c, deleted.code);
  });

  return routes;
}
