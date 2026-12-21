import type { AuditLink } from '@taube-bot/audit/contracts';
import type { TurnKey } from '@taube-bot/audit/server-domain';
import type { RequestId, TaubeSessionId, AgentId } from '@taube-bot/shared/contracts';
import type { AgentApiDependencies } from './agent-api-dependencies';
import { outsideTurnOf } from './turn-of';

/** The turn that ended: the queue entry the server closed. */
export interface EndedTurn {
  readonly agentId: AgentId;
  readonly requestId: RequestId;
  /** `null` when the turn ended before its Taube run was recorded. */
  readonly taubeSessionId: TaubeSessionId | null;
}

/**
 * At the end of a turn the vault audit writes the turn's bundled `ta vault` calls (spec §6),
 * linked to the turn. The calls made while no turn ran (`outsideTurnOf`) are written then as
 * well, without a link. A bundle the audit refuses is logged by the bundler.
 */
export function flushEndedTurn(
  { queries }: Pick<AgentApiDependencies, 'queries'>,
  { agentId, requestId, taubeSessionId }: EndedTurn,
): void {
  if (taubeSessionId !== null) {
    const turn: TurnKey = { agentId, taubeSessionId, turnId: requestId };
    const link: AuditLink = { kind: 'turn', turnId: requestId };
    queries.flush(turn, link);
  }
  queries.flush(outsideTurnOf(agentId), null);
}
