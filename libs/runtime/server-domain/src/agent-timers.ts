import type { Clock } from '@taube-bot/platform/server-kit';
import type { AgentId } from '@taube-bot/shared/contracts';

export type TimerKind = 'idle' | 'retry';

export interface AgentTimers {
  /** Sets the agent's timer of this kind and cancels the one it replaces. */
  set(kind: TimerKind, agentId: AgentId, callback: () => void, delayMs: number): void;
  cancel(kind: TimerKind, agentId: AgentId): void;
  /** Cancels every timer of the agent. */
  forget(agentId: AgentId): void;
  /** Cancels every timer of every agent. */
  clear(): void;
}

/** At most one timer of each kind per agent. */
export function createAgentTimers(clock: Clock): AgentTimers {
  const timers = new Map<string, { cancel(): void }>();
  const key = (kind: TimerKind, agentId: AgentId) => `${kind}:${agentId}`;
  const cancel = (kind: TimerKind, agentId: AgentId) => {
    timers.get(key(kind, agentId))?.cancel();
    timers.delete(key(kind, agentId));
  };
  return {
    cancel,
    forget(agentId) {
      cancel('idle', agentId);
      cancel('retry', agentId);
    },
    clear() {
      timers.forEach((timer) => timer.cancel());
      timers.clear();
    },
    set(kind, agentId, callback, delayMs) {
      cancel(kind, agentId);
      timers.set(key(kind, agentId), clock.setTimer(callback, delayMs));
    },
  };
}
