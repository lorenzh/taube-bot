import type { AgentId } from '@taube-bot/shared/contracts';

/**
 * Stops the server asked for and has not finished. The launcher counts a container against
 * the memory budget until it has stopped, so a start waits for the stops of other agents
 * first, also when the state machine evicted one for it (spec §8.4). A stop that failed for
 * good leaves a container that may still run; its agent's next start stops it first.
 */
export interface StopLedger {
  /** Records a stop that runs; it is forgotten once it settles. */
  track(agentId: AgentId, stop: Promise<void>): void;
  /** Settles when the stops of other agents that run now have settled, or on abort. */
  othersStopped(agentId: AgentId, signal: AbortSignal): Promise<void>;
  /** All attempts to stop the agent's container failed. */
  markFailed(agentId: AgentId): void;
  /** Whether the last stop of the agent failed; clears the mark. */
  takeFailed(agentId: AgentId): boolean;
}

function untilAbort(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) resolve();
    signal.addEventListener('abort', () => resolve(), { once: true });
  });
}

export function createStopLedger(): StopLedger {
  const running = new Map<Promise<void>, AgentId>();
  const failed = new Set<AgentId>();
  return {
    track(agentId, stop) {
      const settled = stop.then(
        () => undefined,
        () => undefined,
      );
      running.set(settled, agentId);
      void settled.then(() => running.delete(settled));
    },
    async othersStopped(agentId, signal) {
      const others = [...running].filter(([, owner]) => owner !== agentId).map(([stop]) => stop);
      if (others.length === 0) return;
      // A start the server ends meanwhile does not wait for the stop of another agent.
      await Promise.race([Promise.all(others), untilAbort(signal)]);
    },
    markFailed: (agentId) => void failed.add(agentId),
    takeFailed: (agentId) => failed.delete(agentId),
  };
}
