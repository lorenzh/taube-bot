import { SkillsTool, type SkillsResult } from '@taube-bot/agents/contracts/skills';
import { MemoryTool, type MemoryResult } from '@taube-bot/chat/contracts';
import { RoutineCommand, type RoutineAnswer } from '@taube-bot/routines/contracts';
import { bodyLimit } from 'hono/body-limit';
import { tooLarge } from './error-status';
import { readBody } from './route-helpers';
import { SHARED_ERROR, type AgentId } from '@taube-bot/shared/contracts';
import {
  AGENT_API_PATH,
  LiveOutput,
  SubagentOffset,
  SubagentStatus,
  AGENT_API_BASE_PATH,
  AGENT_API_ERROR,
} from '@taube-bot/agent-api/contracts';
import type { AgentApiService } from '@taube-bot/agent-api/server-domain';
import type { Logger } from '@taube-bot/platform/server-kit';
import { Hono } from 'hono';
import { errorResponse } from './error-status';
import { addNotifyRoute } from './notify-route';
import { requireToken } from './require-token';
import type { AgentApiEnv } from './route-helpers';
import { addTaubeRoutes } from './taube-routes';
import { addVaultRoutes } from './vault-route';
import { addVaultRunRoute } from './vault-run-route';

export { AGENT_API_BASE_PATH };

export interface AgentApiRoutesOptions {
  readonly service: AgentApiService;
  live?: ((agent: AgentId, event: LiveOutput) => boolean) | undefined;
  skills?: ((agent: AgentId, tool: SkillsTool) => Promise<SkillsResult>) | undefined;
  memory?: ((agent: AgentId, tool: MemoryTool) => MemoryResult) | undefined;
  routines?: ((agent: AgentId, cmd: RoutineCommand) => RoutineAnswer) | undefined;
  subagents?: ((agent: AgentId, status: string, offset: number) => unknown[]) | undefined;
  readonly logger: Logger;
}

/**
 * The agent API for `ta` (spec §4, §8.2), mounted at `AGENT_API_BASE_PATH` on the agent
 * port. Every route needs the container token, has a body cap and validates strictly; the
 * commands only Taube may use answer `forbidden` to every other agent.
 */
export function createAgentApiRoutes({
  service,
  logger,
  subagents,
  live,
  routines,
  memory,
  skills,
}: AgentApiRoutesOptions): Hono {
  const routes = new Hono<AgentApiEnv>();
  routes.use(requireToken(service, logger));
  routes.use(async (c, next) => {
    await next();
    c.res.headers.set('Cache-Control', 'no-store');
  });
  addDataRoutes(routes, { memory, routines, skills });
  addLiveRoute(routes, live);
  routes.get(AGENT_API_PATH.subagents, (c) => {
    const status = SubagentStatus.safeParse(c.req.query('status') ?? 'all');
    const offset = SubagentOffset.safeParse(c.req.query('offset') ?? '0');
    if (!status.success || !offset.success) return errorResponse(c, SHARED_ERROR.invalidInput);
    return c.json(subagents?.(c.get('agentId'), status.data, offset.data) ?? []);
  });
  addNotifyRoute(routes, service);
  addVaultRoutes(routes, service);
  addVaultRunRoute(routes, service);
  addTaubeRoutes(routes, service);
  // After the token check, so only a caller with a token learns which paths exist.
  routes.all('*', (c) => errorResponse(c, AGENT_API_ERROR.notFound));
  routes.onError((error, c) => {
    // The message of an error may hold a value of the request: log its type only.
    logger.error('agent api call failed', { path: c.req.path, error: error.name });
    return errorResponse(c, AGENT_API_ERROR.internal);
  });
  // The caller's environment type stays inside; the app that mounts the routes sees a plain Hono.
  return new Hono().route('/', routes);
}
function addDataRoutes(
  routes: Hono<AgentApiEnv>,
  { memory, routines, skills }: Pick<AgentApiRoutesOptions, 'memory' | 'routines' | 'skills'>,
) {
  routes.post(
    AGENT_API_PATH.routines,
    bodyLimit({ maxSize: 128 * 1024, onError: tooLarge }),
    async (c) => {
      const cmd = await readBody(c, RoutineCommand);
      if (!cmd.ok || !routines) return errorResponse(c, SHARED_ERROR.invalidInput);
      return c.json(routines(c.get('agentId'), cmd.value));
    },
  );

  routes.post(
    AGENT_API_PATH.skills,
    bodyLimit({ maxSize: 16 * 1024, onError: tooLarge }),
    async (c) => {
      const cmd = await readBody(c, SkillsTool);
      if (!cmd.ok || !skills) return errorResponse(c, SHARED_ERROR.invalidInput);
      return c.json(await skills(c.get('agentId'), cmd.value));
    },
  );
  routes.post(
    AGENT_API_PATH.memory,
    bodyLimit({ maxSize: 16 * 1024, onError: tooLarge }),
    async (c) => {
      const cmd = await readBody(c, MemoryTool);
      if (!cmd.ok || !memory) return errorResponse(c, SHARED_ERROR.invalidInput);
      return c.json(memory(c.get('agentId'), cmd.value));
    },
  );
}

function addLiveRoute(routes: Hono<AgentApiEnv>, live: AgentApiRoutesOptions['live']) {
  routes.post(
    AGENT_API_PATH.live,
    bodyLimit({ maxSize: 32 * 1024, onError: tooLarge }),
    async (c) => {
      const event = await readBody(c, LiveOutput);
      if (!event.ok) return errorResponse(c, SHARED_ERROR.invalidInput);
      return c.json({ accepted: live?.(c.get('agentId'), event.value) ?? false });
    },
  );
}
