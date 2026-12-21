import { createManualClock } from '@taube-bot/platform/server-kit';
import type { ContainerEffectType, ContainerStatus } from '@taube-bot/runtime/contracts';
import { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import {
  createContainerSupervisor,
  type ContainerSupervisor,
  type RuntimeChange,
  type StoredAgent,
} from './container-supervisor';
import { resolveIdleMinutes } from './idle';

// Test setup for the supervisor specs: a manual clock, recorded changes and helpers that
// drive an agent through a start.

export const START = new Date('2026-03-01T10:00:00.000Z');
export const MINUTE = 60_000;
export const MIRA = AgentId.parse('mira');
export const OTTO = AgentId.parse('otto');
export const LENA = AgentId.parse('lena');
export const SUB_A = TaubeSessionId.parse('sub-a');

export interface SetupOptions {
  readonly maxRunning?: number;
  readonly globalIdleMinutes?: number;
  readonly agentIdleMinutes?: number | null;
}

export function setup({
  maxRunning = 2,
  globalIdleMinutes = 20,
  agentIdleMinutes = null,
}: SetupOptions = {}) {
  const clock = createManualClock(START);
  const idle = { agent: agentIdleMinutes, global: globalIdleMinutes };
  const limits = { maxRunning };
  const changes: RuntimeChange[] = [];
  const supervisor = createContainerSupervisor({
    clock,
    maxRunning: () => limits.maxRunning,
    idleMinutesOf: () => resolveIdleMinutes(idle.agent, idle.global),
    onChange: (change) => changes.push(change),
  });
  const effects = (agentId: AgentId): ContainerEffectType[] =>
    changes
      .filter((change) => change.agentId === agentId)
      .flatMap((change) => change.effects.map((effect) => effect.type));
  const count = (agentId: AgentId, type: ContainerEffectType) =>
    effects(agentId).filter((effect) => effect === type).length;
  return { clock, supervisor, changes, effects, count, idle, limits };
}

export type Setup = ReturnType<typeof setup>;

/** The ID of the agent's current start, which the events of that start carry. */
export function startIdOf(supervisor: ContainerSupervisor, agentId: AgentId): number {
  const status = supervisor.status(agentId);
  if (status.state === 'ready' || status.state === 'working') return status.startId;
  if (status.state === 'starting' && status.startId !== null) return status.startId;
  throw new Error(`${agentId} has no running start`);
}

/** A message starts the container; its turn runs and ends with an empty queue. */
export function answerOneMessage({ supervisor }: Setup, agentId: AgentId) {
  supervisor.dispatch(agentId, { type: 'entryQueued', kind: 'message' });
  supervisor.dispatch(agentId, {
    type: 'setupDone',
    startId: startIdOf(supervisor, agentId),
    nextEntry: 'message',
  });
  supervisor.dispatch(agentId, { type: 'turnEnded', nextEntry: null });
}

export function startWorking({ supervisor }: Setup, agentId: AgentId) {
  supervisor.dispatch(agentId, { type: 'entryQueued', kind: 'message' });
  supervisor.dispatch(agentId, {
    type: 'setupDone',
    startId: startIdOf(supervisor, agentId),
    nextEntry: 'message',
  });
}

/** An agent as the database keeps it, without a stored start ID. */
export function stored(status: ContainerStatus, lastActivityAt: Date | null): StoredAgent {
  return { status, lastActivityAt, lastStartId: null };
}
