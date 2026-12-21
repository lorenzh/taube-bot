import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { hasActivityBesideTurn } from './from-running';

export interface EvictionCandidate {
  readonly agentId: AgentId;
  readonly status: ContainerStatus;
  readonly lastActivityAt: Date;
}

/** Only a ready container without sub-agents or `vault run` may make room (spec §8.4). */
function evictable(status: ContainerStatus): boolean {
  return status.state === 'ready' && !hasActivityBesideTurn(status);
}

/**
 * The agent to stop when a start needs a slot: the one idle longest among those without
 * activity. `undefined` when every running agent is active; then the start waits.
 */
export function chooseEviction(candidates: readonly EvictionCandidate[]): AgentId | undefined {
  return candidates
    .filter(({ status }) => evictable(status))
    .reduce<EvictionCandidate | undefined>(
      (oldest, candidate) =>
        oldest === undefined || candidate.lastActivityAt < oldest.lastActivityAt
          ? candidate
          : oldest,
      undefined,
    )?.agentId;
}
