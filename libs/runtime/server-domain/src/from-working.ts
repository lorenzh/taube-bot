import type { ContainerEvent, NextEntry, StatusOf } from '@taube-bot/runtime/contracts';
import { fromRunning } from './from-running';
import { nextTurnIf, RESET_IDLE, type Transition } from './transition-result';

/** The turn is over: the next waiting entry runs, else the container is ready (spec §2.1). */
function afterTurn(
  status: StatusOf<'working'>,
  nextEntry: NextEntry,
): StatusOf<'ready' | 'working'> {
  return nextEntry === null ? { ...status, state: 'ready' } : status;
}

export function fromWorking(status: StatusOf<'working'>, event: ContainerEvent): Transition {
  switch (event.type) {
    case 'entryQueued':
      // At most one main-agent turn runs; the entry waits for the end of this one (§2.3).
      return { status, effects: [RESET_IDLE] };
    case 'turnEnded':
      return {
        status: afterTurn(status, event.nextEntry),
        effects: [...nextTurnIf(event.nextEntry !== null), RESET_IDLE],
      };
    case 'turnAborted':
      // Sub-agents keep running; waiting entries stay and run next (spec §2.1, §2.3).
      return {
        status: afterTurn(status, event.nextEntry),
        effects: [
          { type: 'abortRunningTurn', reason: event.reason },
          ...nextTurnIf(event.nextEntry !== null),
          RESET_IDLE,
        ],
      };
    default:
      return fromRunning(status, event);
  }
}
