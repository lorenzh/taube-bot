import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { hasActivityBesideTurn } from './from-running';

export interface EvictionCandidate {
  readonly agentId: AgentId;
  readonly status: ContainerStatus;
  /** `null` when unknown, e.g. restored without one; such an agent makes room last. */
  readonly lastActivityAt: Date | null;
}

/** Only a ready container without sub-agents or `vault run` may make room (spec §8.4). */
function evictable(status: ContainerStatus): boolean {
  return status.state === 'ready' && !hasActivityBesideTurn(status);
}

/** Whether `candidate` has been idle longer than `current`; unknown activity counts as newest. */
function idleLonger(candidate: EvictionCandidate, current: EvictionCandidate): boolean {
  if (candidate.lastActivityAt === null) return false;
  return current.lastActivityAt === null || candidate.lastActivityAt < current.lastActivityAt;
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
        oldest === undefined || idleLonger(candidate, oldest) ? candidate : oldest,
      undefined,
    )?.agentId;
}
