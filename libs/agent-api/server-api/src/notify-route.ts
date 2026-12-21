import { AGENT_API_LIMITS, AGENT_API_PATH, NotifyInput } from '@taube-bot/agent-api/contracts';
import type { AgentApiService } from '@taube-bot/agent-api/server-domain';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { tooLarge } from './error-status';
import { answer, readBody, type AgentApiEnv } from './route-helpers';

/** `POST /notify` (`ta notify TEXT`): a push to the user, at most 30 per agent and hour. */
export function addNotifyRoute(routes: Hono<AgentApiEnv>, service: AgentApiService): void {
  routes.post(
    AGENT_API_PATH.notify,
    bodyLimit({ maxSize: AGENT_API_LIMITS.notifyBodyBytes, onError: tooLarge }),
    async (c) => {
      const input = await readBody(c, NotifyInput);
      return answer(c, input.ok ? service.notify(c.get('agentId'), input.value) : input);
    },
  );
}
