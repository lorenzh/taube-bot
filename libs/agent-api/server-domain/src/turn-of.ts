import type { TurnKey } from '@taube-bot/audit/server-domain';
import type { QueueService } from '@taube-bot/queue/server-domain';
import type { AgentId } from '@taube-bot/shared/contracts';

/**
 * Stands in for the turn when an agent calls while none runs, such as a sub-agent after its
 * main agent's turn ended. Those calls share one bundle per agent; it is written when the
 * next turn ends (spec §6). The placeholder only keys that bundle; the events it writes name no
 * Taube session (`null`).
 */
export const OUTSIDE_TURN = 'outside-turn';

export const outsideTurnOf = (agentId: AgentId): TurnKey => ({
  agentId,
  taubeSessionId: null,
  turnId: OUTSIDE_TURN,
});

/**
 * The turn an agent's `ta vault` call belongs to: the queue entry the server dispatched and
 * has not closed, with the Taube session it recorded. Only the server's own records name it;
 * nothing of the request does, so an agent cannot open turns of its own and spread its calls
 * over them (audit README). A claimed entry whose session is not recorded yet counts as none.
 */
export function turnOf(queue: Pick<QueueService, 'listSent'>, agentId: AgentId): TurnKey {
  // One entry per agent is `sent` at a time (spec §2.3).
  const running = queue.listSent().find((entry) => entry.agentId === agentId);
  if (running === undefined || running.taubeSessionId === null) return outsideTurnOf(agentId);
  return { agentId, taubeSessionId: running.taubeSessionId, turnId: running.requestId };
}
