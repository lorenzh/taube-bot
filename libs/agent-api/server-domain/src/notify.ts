import {
  AGENT_API_ERROR,
  type NotifyInput,
  type NotifyResult,
} from '@taube-bot/agent-api/contracts';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import type { AgentApiDependencies } from './agent-api-dependencies';
import type { NotifyLimiter } from './notify-limiter';

/**
 * `ta notify TEXT` (spec §4.2): at most 30 per agent and hour. The place is taken before the
 * push goes out, so a push that fails still counts: an agent cannot loop on a broken push.
 */
export function notifyUser(
  deps: Pick<AgentApiDependencies, 'agents' | 'notify'>,
  limiter: NotifyLimiter,
  agentId: AgentId,
  { text }: NotifyInput,
): Result<NotifyResult, typeof AGENT_API_ERROR.notifyLimit> {
  const taken = limiter.take(agentId);
  if (!taken.ok) return err(AGENT_API_ERROR.notifyLimit);
  const agent = deps.agents.get(agentId);
  deps.notify({ agentId, agentName: agent.ok ? agent.value.name : agentId, text });
  return ok({ sent: true, remaining: taken.value });
}
