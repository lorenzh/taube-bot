import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { chooseEviction, type EvictionCandidate } from './eviction';

/** Containers that count toward `maxRunning`; one in `error` is already stopped (§2.1). */
export function holdsSlot(status: ContainerStatus): boolean {
  switch (status.state) {
    case 'starting':
      return status.phase !== 'waiting-for-slot';
    case 'ready':
    case 'working':
      return true;
    default:
      return false;
  }
}

export interface SlotState {
  /** Agents waiting for a slot, in the order they asked. */
  readonly waiting: readonly AgentId[];
  readonly agents: readonly EvictionCandidate[];
  readonly maxRunning: number;
}

export type SlotStep =
  | { readonly type: 'grant'; readonly agentId: AgentId }
  | { readonly type: 'evict'; readonly agentId: AgentId };

/**
 * The next step for the first waiting start (spec §8.4): take a free slot, or stop the agent
 * idle longest to make one. `undefined` when nobody waits or every running agent is active;
 * then the start waits until a container stops or its activity ends.
 */
export function nextSlotStep({ waiting, agents, maxRunning }: SlotState): SlotStep | undefined {
  const first = waiting[0];
  if (first === undefined) return undefined;
  const used = agents.filter(({ status }) => holdsSlot(status)).length;
  if (used < maxRunning) return { type: 'grant', agentId: first };
  const victim = chooseEviction(agents);
  return victim === undefined ? undefined : { type: 'evict', agentId: victim };
}

export interface Admission {
  readonly agents: () => readonly EvictionCandidate[];
  readonly maxRunning: number;
  readonly evict: (agentId: AgentId) => void;
  readonly grant: (agentId: AgentId) => void;
}

export interface SlotQueue {
  request(agentId: AgentId): void;
  forget(agentId: AgentId): void;
  /** Grants free slots and evicts idle agents until no waiting start can go on. */
  admit(admission: Admission): void;
}

const isWaiting = (status: ContainerStatus) =>
  status.state === 'starting' && status.phase === 'waiting-for-slot';

/** Starts that wait for a slot, served in the order they asked (spec §8.4). */
export function createSlotQueue(): SlotQueue {
  let waiting: AgentId[] = [];
  const nextStep = ({ agents, maxRunning }: Admission) => {
    const current = agents();
    // An agent that left `waiting-for-slot` some other way (restored, deleted) waits no more.
    waiting = waiting.filter((agentId) =>
      current.some((agent) => agent.agentId === agentId && isWaiting(agent.status)),
    );
    return nextSlotStep({ waiting, agents: current, maxRunning });
  };
  return {
    request: (agentId) => void waiting.push(agentId),
    forget: (agentId) => void (waiting = waiting.filter((waiter) => waiter !== agentId)),
    admit(admission) {
      for (let step = nextStep(admission); step !== undefined; step = nextStep(admission)) {
        if (step.type === 'grant') waiting.shift();
        (step.type === 'grant' ? admission.grant : admission.evict)(step.agentId);
      }
    },
  };
}
