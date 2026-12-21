import { AGENT_API_LIMITS, AGENT_API_PATH, ChatHistoryQuery } from '@taube-bot/agent-api/contracts';
import type { AgentApiService } from '@taube-bot/agent-api/server-domain';
import { AgentIdParam } from '@taube-bot/chat/contracts';
import type { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { tooLarge } from './error-status';
import { answer, readInput, type AgentApiEnv } from './route-helpers';

const PROPOSALS = [
  ['post', AGENT_API_PATH.agents],
  ['patch', `${AGENT_API_PATH.agents}/:id`],
  ['delete', `${AGENT_API_PATH.agents}/:id`],
  ['put', AGENT_API_PATH.globalInstructions],
  ['put', AGENT_API_PATH.globalSetup],
] as const;

/**
 * The commands only Taube may use (spec §4.2). The service checks the caller in every one of
 * them, so another agent gets `forbidden` before anything else is looked at, also for a body
 * or a query that would be invalid.
 */
export function addTaubeRoutes(routes: Hono<AgentApiEnv>, service: AgentApiService): void {
  routes.get(AGENT_API_PATH.agents, (c) => answer(c, service.listAgents(c.get('agentId'))));
  routes.get(`${AGENT_API_PATH.chat}/:agentId`, (c) => {
    const caller = c.get('agentId');
    const allowed = service.requireTaube(caller);
    if (!allowed.ok) return answer(c, allowed);
    const agentId = readInput(AgentIdParam, c.req.param('agentId'));
    const query = readInput(ChatHistoryQuery, c.req.query());
    if (!agentId.ok || !query.ok) return answer(c, agentId.ok ? query : agentId);
    return answer(c, service.chatHistory(caller, agentId.value, query.value));
  });
  // The proposals (spec §4.3) come later; the route answers `forbidden` or `not-available`.
  const limit = bodyLimit({ maxSize: AGENT_API_LIMITS.emptyBodyBytes, onError: tooLarge });
  for (const [method, path] of PROPOSALS) {
    routes[method](path, limit, (c) => answer(c, service.proposeChange(c.get('agentId'))));
  }
}
