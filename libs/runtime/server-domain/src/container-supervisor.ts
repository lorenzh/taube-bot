import type { Clock } from '@taube-bot/platform/server-kit';
import type {
  ContainerEffect,
  ContainerEvent,
  ContainerStatus,
} from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { createAgentTimers, type AgentTimers } from './agent-timers';
import type { EvictionCandidate } from './eviction';
import { createIdleTracker, type IdleTracker } from './idle-tracker';
import { createSlotQueue, type SlotQueue } from './slot-admission';
import { transition } from './transition';

/**
 * One applied transition. Changes arrive in order; when a start needs another agent's slot,
 * that agent's `stopContainer` comes right before the `startContainer`, and the container
 * control should finish the stop first (the launcher checks the memory budget, spec §8.4).
 * The supervisor already handled `requestSlot`, `scheduleRetry`, `cancelRetry` and the
 * idle timer of `resetIdle`; the container control stores `status` and `lastActivityAt`.
 */
export interface RuntimeChange {
  readonly agentId: AgentId;
  readonly status: ContainerStatus;
  readonly effects: readonly ContainerEffect[];
  readonly lastActivityAt: Date | null;
}

export interface SupervisorDependencies {
  readonly clock: Clock;
  /** `maxRunning` of the server settings, read whenever a start waits for a slot. */
  maxRunning(): number;
  /** The idle time that applies to the agent (`resolveIdleMinutes`). */
  idleMinutesOf(agentId: AgentId): number;
  onChange(change: RuntimeChange): void;
}

export interface ContainerSupervisor {
  dispatch(agentId: AgentId, event: ContainerEvent): void;
  status(agentId: AgentId): ContainerStatus;
  lastActivityAt(agentId: AgentId): Date | undefined;
}

const STOPPED: ContainerStatus = { state: 'stopped' };
const RETRY_DUE: ContainerEvent = { type: 'retryDue' };
/** Only an agent that never was active lacks a last activity; it is never evictable. */
const NEVER = new Date(0);

interface OwnEffectParts {
  readonly slots: SlotQueue;
  readonly timers: AgentTimers;
  readonly idle: IdleTracker;
  readonly dispatch: (agentId: AgentId, event: ContainerEvent) => void;
}

/** Carries out the effects that belong to the supervisor; the rest go to the container control. */
function ownEffectHandler({ slots, timers, idle, dispatch }: OwnEffectParts) {
  return (agentId: AgentId, effect: ContainerEffect): void => {
    switch (effect.type) {
      case 'requestSlot':
        return slots.request(agentId);
      case 'scheduleRetry':
        return timers.set('retry', agentId, () => dispatch(agentId, RETRY_DUE), effect.delayMs);
      case 'cancelRetry':
        return timers.cancel('retry', agentId);
      case 'resetIdle':
        return idle.touch(agentId);
      default:
        return undefined;
    }
  };
}

function candidates(
  statuses: ReadonlyMap<AgentId, ContainerStatus>,
  idle: IdleTracker,
): EvictionCandidate[] {
  return [...statuses].map(([agentId, status]) => ({
    agentId,
    status,
    lastActivityAt: idle.lastActivityAt(agentId) ?? NEVER,
  }));
}

/**
 * Runs the state machine for every agent: keeps each status, runs the idle timer and the
 * retry timers on the injected clock and hands out the `maxRunning` slots (spec §2, §8.4).
 */
export function createContainerSupervisor(deps: SupervisorDependencies): ContainerSupervisor {
  const statuses = new Map<AgentId, ContainerStatus>();
  const timers = createAgentTimers(deps.clock);
  const idle = createIdleTracker({
    clock: deps.clock,
    timers,
    idleMinutesOf: deps.idleMinutesOf,
    onIdle: (agentId) => dispatch(agentId, { type: 'idleTimeReached' }),
  });
  const slots = createSlotQueue();
  const status = (agentId: AgentId) => statuses.get(agentId) ?? STOPPED;

  const handleOwn = ownEffectHandler({ slots, timers, idle, dispatch });

  function apply(agentId: AgentId, event: ContainerEvent) {
    const before = status(agentId);
    const next = transition(before, event);
    statuses.set(agentId, next.status);
    next.effects.forEach((effect) => handleOwn(agentId, effect));
    if (next.status !== before || next.effects.length > 0) {
      const lastActivityAt = idle.lastActivityAt(agentId) ?? null;
      deps.onChange({ agentId, status: next.status, effects: next.effects, lastActivityAt });
    }
  }

  function dispatch(agentId: AgentId, event: ContainerEvent) {
    apply(agentId, event);
    const agents = () => candidates(statuses, idle);
    slots.admit({ agents, maxRunning: deps.maxRunning(), apply });
  }

  return { dispatch, status, lastActivityAt: idle.lastActivityAt };
}
