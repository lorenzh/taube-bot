import type { Clock } from '@taube-bot/platform/server-kit';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { AgentTimers } from './agent-timers';
import { isIdleFor, minutesToMs } from './idle';

export interface IdleTrackerDependencies {
  readonly clock: Clock;
  readonly timers: AgentTimers;
  idleMinutesOf(agentId: AgentId): number;
  /** Called once the agent has been idle for its whole idle time. */
  onIdle(agentId: AgentId): void;
}

export interface IdleTracker {
  /** Records activity now and restarts the agent's idle timer (spec §2.1). */
  touch(agentId: AgentId): void;
  lastActivityAt(agentId: AgentId): Date | undefined;
}

/**
 * Last activity per agent and a timer that fires when the idle time is over. The state
 * machine decides whether the container may stop then (spec §2.1).
 */
export function createIdleTracker(deps: IdleTrackerDependencies): IdleTracker {
  const lastActivity = new Map<AgentId, Date>();

  function arm(agentId: AgentId, since: Date) {
    const elapsed = deps.clock.now().getTime() - since.getTime();
    const delayMs = minutesToMs(deps.idleMinutesOf(agentId)) - elapsed;
    deps.timers.set('idle', agentId, () => onTimer(agentId, since), delayMs);
  }

  function onTimer(agentId: AgentId, since: Date) {
    // The agent's idle time may have grown since the timer was set.
    if (isIdleFor(since, deps.clock.now(), deps.idleMinutesOf(agentId))) {
      deps.onIdle(agentId);
    } else {
      arm(agentId, since);
    }
  }

  return {
    touch(agentId) {
      const now = deps.clock.now();
      lastActivity.set(agentId, now);
      arm(agentId, now);
    },
    lastActivityAt: (agentId) => lastActivity.get(agentId),
  };
}
