import {
  START_RETRY_DELAYS_MS,
  type ContainerEffect,
  type ContainerEvent,
  type FailureCause,
  type QueueEntryKind,
  type StatusOf,
} from '@taube-bot/runtime/contracts';
import {
  DISCARD_ENTRY,
  nextTurnIf,
  RESET_IDLE,
  STOP_CONTAINER,
  unchanged,
  type Transition,
} from './transition-result';

const START_CONTAINER = { type: 'startContainer' } as const;

/**
 * A failed start stops the container and schedules the next automatic retry; after the
 * last one it sends a push instead and waits for a new entry or "Erneut versuchen" (§2.2).
 */
function failStart(attempt: number, cause: FailureCause): Transition {
  const delayMs = START_RETRY_DELAYS_MS[attempt];
  const nextAttempt = delayMs === undefined ? null : attempt + 1;
  const followUp: ContainerEffect =
    delayMs === undefined
      ? { type: 'notifyPush', cause }
      : { type: 'scheduleRetry', attempt: attempt + 1, delayMs };
  return {
    status: { state: 'error', cause, during: 'start', nextAttempt },
    effects: [STOP_CONTAINER, followUp],
  };
}

function onEntry(status: StatusOf<'starting'>, kind: QueueEntryKind): Transition {
  // A `subagent` entry that falls due before the container is ready is discarded (§2.3).
  return { status, effects: [kind === 'subagent' ? DISCARD_ENTRY : RESET_IDLE] };
}

export function fromStarting(status: StatusOf<'starting'>, event: ContainerEvent): Transition {
  switch (event.type) {
    case 'slotGranted':
      return { status: { ...status, phase: 'creating' }, effects: [START_CONTAINER] };
    case 'startProgressed':
      return { status: { ...status, phase: event.phase }, effects: [] };
    case 'entryQueued':
      return onEntry(status, event.kind);
    case 'setupDone':
      return {
        status: {
          state: event.nextEntry === null ? 'ready' : 'working',
          subagents: [],
          vaultRuns: 0,
        },
        effects: [...nextTurnIf(event.nextEntry !== null), RESET_IDLE],
      };
    case 'startFailed':
    case 'containerExited':
      return failStart(status.attempt, event.cause);
    default:
      return unchanged(status);
  }
}
