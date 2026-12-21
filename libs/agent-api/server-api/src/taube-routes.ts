import { ProposalChange } from '@taube-bot/agents/contracts';
import { SHARED_ERROR } from '@taube-bot/shared/contracts';
import { errorResponse } from './error-status';
import * as z from 'zod';
import { readBody } from './route-helpers';
import { AGENT_API_LIMITS, AGENT_API_PATH, ChatHistoryQuery } from '@taube-bot/agent-api/contracts';
import type { AgentApiService } from '@taube-bot/agent-api/server-domain';
import { AgentIdParam } from '@taube-bot/chat/contracts';
import type { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { tooLarge } from './error-status';
import { answer, readInput, type AgentApiEnv } from './route-helpers';

const PROPOSALS = [
  ['post', AGENT_API_PATH.agents, 'agents-create'],
  ['patch', AGENT_API_PATH.agents + '/:id', 'agents-update'],
  ['delete', AGENT_API_PATH.agents + '/:id', 'agents-delete'],
  ['put', AGENT_API_PATH.globalInstructions, 'global-instructions'],
  ['put', AGENT_API_PATH.globalSetup, 'global-setup'],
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
  const limit = bodyLimit({ maxSize: AGENT_API_LIMITS.proposalBodyBytes, onError: tooLarge });
  for (const [method, path, action] of PROPOSALS) {
    routes[method](path, limit, async (c) => {
      const caller = c.get('agentId');
      const allowed = service.requireTaube(caller);
      if (!allowed.ok) return answer(c, allowed);
      const target =
        method === 'patch' || method === 'delete' ? { agentId: c.req.param('id') } : {};
      const body =
        method === 'delete'
          ? { ok: true as const, value: {} }
          : await readBody(c, z.record(z.string(), z.unknown()));
      if (!body.ok) return answer(c, body);
      const data = method === 'post' || method === 'patch' ? { fields: body.value } : body.value;
      if ('action' in data) return errorResponse(c, SHARED_ERROR.invalidInput);
      const proposal = readInput(ProposalChange, { action, ...target, ...data });
      return answer(c, proposal.ok ? service.proposeChange(caller, proposal.value) : proposal);
    });
  }
}
