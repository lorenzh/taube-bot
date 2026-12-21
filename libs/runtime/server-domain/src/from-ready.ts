import type { ContainerEvent, StatusOf } from '@taube-bot/runtime/contracts';
import { fromRunning, hasActivityBesideTurn } from './from-running';
import { RESET_IDLE, RUN_NEXT_TURN, STOP_CONTAINER, type Transition } from './transition-result';

const STOPPED = { state: 'stopped' } as const;

export function fromReady(status: StatusOf<'ready'>, event: ContainerEvent): Transition {
  switch (event.type) {
    case 'entryQueued':
      // Only here does a `subagent` entry run a turn (spec §2.3).
      return { status: { ...status, state: 'working' }, effects: [RUN_NEXT_TURN, RESET_IDLE] };
    case 'idleTimeReached':
      return hasActivityBesideTurn(status)
        ? { status, effects: [] }
        : { status: STOPPED, effects: [STOP_CONTAINER] };
    case 'evicted':
      // The supervisor evicts only an agent without activity (spec §8.4).
      return { status: STOPPED, effects: [STOP_CONTAINER] };
    default:
      return fromRunning(status, event);
  }
}
