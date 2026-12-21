import type { Clock } from '@taube-bot/platform/server-kit';
import type {
  ContainerEffect,
  ContainerEvent,
  ContainerStatus,
  StartId,
} from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { createAgentTimers, type AgentTimers } from './agent-timers';
import type { EvictionCandidate } from './eviction';
import { createIdleTracker, type IdleTracker } from './idle-tracker';
import { createSlotQueue, type SlotQueue } from './slot-admission';
import { createStartIds, type StartIds } from './start-ids';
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
  /**
   * Call after a settings change: a lowered idle time applies at once instead of when the
   * timer set for the old one fires, and a raised `maxRunning` lets waiting starts go on.
   */
  reevaluate(): void;
  /**
   * Records an agent's status and last activity from the database after a server restart
   * (spec §2.4); it dispatches nothing. `lastStartId` is the start that last got a container,
   * kept after it stopped, so no new start repeats its ID. Call `reevaluate` once every agent
   * is restored: it runs the idle check and hands out slots.
   */
  restore(agentId: AgentId, stored: StoredAgent): void;
  /**
   * Drops a deleted agent: its status, its place in the slot queue and its timers. It emits
   * no `stopContainer`; the container control stops the agent's container itself.
   */
  forget(agentId: AgentId): void;
  /** Cancels every idle and retry timer: the server shuts down and decides nothing more. */
  close(): void;
}

/** What the database keeps of an agent for the restart (spec §2.4). */
export interface StoredAgent {
  readonly status: ContainerStatus;
  readonly lastActivityAt: Date | null;
  readonly lastStartId: StartId | null;
}

const STOPPED: ContainerStatus = { state: 'stopped' };
const RETRY_DUE: ContainerEvent = { type: 'retryDue' };
const IDLE_TIME_REACHED: ContainerEvent = { type: 'idleTimeReached' };
const EVICTED: ContainerEvent = { type: 'evicted' };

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
    lastActivityAt: idle.lastActivityAt(agentId) ?? null,
  }));
}

interface RegistryParts extends Omit<OwnEffectParts, 'dispatch'> {
  readonly statuses: Map<AgentId, ContainerStatus>;
  readonly startIds: StartIds;
  readonly admit: () => void;
  readonly clock: Clock;
}

const isRunning = (status: ContainerStatus) =>
  status.state === 'ready' || status.state === 'working';

/** `restore` and `forget`: agents that enter or leave the supervisor without an event. */
function registry({ statuses, slots, timers, idle, startIds, admit, clock }: RegistryParts) {
  return {
    // Only records: a slot or an idle stop decided before every agent is back could hand
    // out a slot or a start ID that a later restored agent still holds.
    restore(agentId: AgentId, { status, lastActivityAt, lastStartId }: StoredAgent) {
      statuses.set(agentId, status);
      startIds.seen(status);
      if (lastStartId !== null) startIds.seenId(lastStartId);
      if (status.state === 'starting' && status.phase === 'waiting-for-slot') {
        slots.request(agentId);
      }
      // A running container without a stored activity counts as active from now, so its
      // idle timer runs (spec §2.4 step 5).
      const since = lastActivityAt ?? (isRunning(status) ? clock.now() : null);
      if (since !== null) idle.restore(agentId, since);
    },
    forget(agentId: AgentId) {
      statuses.delete(agentId);
      slots.forget(agentId);
      timers.forget(agentId);
      idle.forget(agentId);
      admit();
    },
  };
}

/**
 * Runs the state machine for every agent: keeps each status, runs the idle timer and the
 * retry timers on the injected clock and hands out the `maxRunning` slots (spec §2, §8.4).
 */
export function createContainerSupervisor(deps: SupervisorDependencies): ContainerSupervisor {
  const statuses = new Map<AgentId, ContainerStatus>();
  const timers = createAgentTimers(deps.clock);
  const { clock, idleMinutesOf } = deps;
  const onIdle = (agentId: AgentId) => dispatch(agentId, IDLE_TIME_REACHED);
  const idle = createIdleTracker({ clock, timers, idleMinutesOf, onIdle });
  const slots = createSlotQueue();
  const startIds = createStartIds();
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

  function admit() {
    slots.admit({
      agents: () => candidates(statuses, idle),
      maxRunning: deps.maxRunning(),
      evict: (agentId) => apply(agentId, EVICTED),
      grant: (agentId) => apply(agentId, { type: 'slotGranted', startId: startIds.next() }),
    });
  }

  function dispatch(agentId: AgentId, event: ContainerEvent) {
    apply(agentId, event);
    admit();
  }

  const reevaluate = () => {
    idle.refresh();
    admit();
  };
  const lastActivityAt = (agentId: AgentId) => idle.lastActivityAt(agentId);
  const agents = registry({ statuses, slots, timers, idle, startIds, admit, clock });
  return { dispatch, status, lastActivityAt, reevaluate, close: () => timers.clear(), ...agents };
}
