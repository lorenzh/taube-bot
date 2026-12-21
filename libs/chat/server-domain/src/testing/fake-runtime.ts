import { transition } from '@taube-bot/runtime/server-domain';
import type { ContainerEvent, ContainerStatus } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { ChatRuntime } from '../chat-dependencies';
import type { ChatEffect } from '../chat-service';

/**
 * The container state machine without containers: events go through the real `transition`,
 * and the chat's effects come back later, as the container control forwards them.
 */
export function createFakeRuntime(initial: ContainerStatus) {
  const statuses = new Map<AgentId, ContainerStatus>();
  const events: { agentId: AgentId; event: ContainerEvent }[] = [];
  let onEffect: (agentId: AgentId, effect: ChatEffect) => void = () => undefined;
  const setupOutputs = new Map<AgentId, readonly string[]>();
  const runtime: ChatRuntime = {
    setupOutput: (agentId) => setupOutputs.get(agentId) ?? [],
    status: (agentId) => statuses.get(agentId) ?? initial,
    dispatch(agentId, event) {
      events.push({ agentId, event });
      const next = transition(runtime.status(agentId), event);
      statuses.set(agentId, next.status);
      for (const effect of next.effects) {
        if (effect.type === 'runNextTurn' || effect.type === 'abortRunningTurn') {
          queueMicrotask(() => onEffect(agentId, effect));
        }
      }
    },
  };
  return {
    runtime,
    events,
    statuses,
    setupOutputs,
    connect(handler: (agentId: AgentId, effect: ChatEffect) => void) {
      onEffect = handler;
    },
  };
}
