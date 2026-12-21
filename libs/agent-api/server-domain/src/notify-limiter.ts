import { AGENT_API_LIMITS } from '@taube-bot/agent-api/contracts';
import type { Clock } from '@taube-bot/platform/server-kit';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';

export interface NotifyLimiter {
  /**
   * Counts one notification of the agent and says how many it may still send within the hour;
   * `limit` once it sent 30 within the last hour. A refused call is not counted.
   */
  take(agentId: AgentId): Result<number, 'limit'>;
  /** Drops the agent's record; a deleted agent's ID is never given out again. */
  forget(agentId: AgentId): void;
}

/**
 * A sliding window per agent: the times of its last sent notifications, at most 30 of them.
 * Sub-agents call with their main agent's token, so they count together (spec §4.1). Memory
 * is at most 30 numbers per agent and the call has no await, so two calls at once cannot
 * both take the last place.
 */
export function createNotifyLimiter(clock: Clock): NotifyLimiter {
  const { notifyPerHour, notifyWindowMs } = AGENT_API_LIMITS;
  const sent = new Map<AgentId, number[]>();
  return {
    take(agentId) {
      const now = clock.now().getTime();
      const recent = (sent.get(agentId) ?? []).filter((at) => now - at < notifyWindowMs);
      if (recent.length >= notifyPerHour) {
        sent.set(agentId, recent);
        return err('limit');
      }
      sent.set(agentId, [...recent, now]);
      return ok(notifyPerHour - recent.length - 1);
    },
    forget: (agentId) => void sent.delete(agentId),
  };
}
