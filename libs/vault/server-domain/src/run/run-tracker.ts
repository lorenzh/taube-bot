import type { AgentId } from '@taube-bot/shared/contracts';

export interface RunTracker {
  runningOf(agentId: AgentId): number;
  started(agentId: AgentId): void;
  ended(agentId: AgentId): void;
}

/**
 * Counts each agent's running `vault run` calls for the per-agent cap and tells the
 * container control, which keeps the container from an idle stop meanwhile (spec §2.1).
 */
export function createRunTracker(ports: {
  readonly onRunStarted: (agentId: AgentId) => void;
  readonly onRunEnded: (agentId: AgentId) => void;
}): RunTracker {
  const running = new Map<AgentId, number>();
  return {
    runningOf: (agentId) => running.get(agentId) ?? 0,
    started(agentId) {
      running.set(agentId, (running.get(agentId) ?? 0) + 1);
      ports.onRunStarted(agentId);
    },
    ended(agentId) {
      const left = (running.get(agentId) ?? 1) - 1;
      if (left === 0) running.delete(agentId);
      else running.set(agentId, left);
      ports.onRunEnded(agentId);
    },
  };
}
