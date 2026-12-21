import {
  START_RETRY_DELAYS_MS,
  type ContainerEffect,
  type ContainerEvent,
  type FailureCause,
  type QueueEntryKind,
  type StartId,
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

/** Events that belong to one start and carry its ID (spec §2.2). */
type StartEvent = Extract<
  ContainerEvent,
  { type: 'startProgressed' | 'setupDone' | 'startFailed' | 'containerExited' }
>;

function onStartEvent(status: StatusOf<'starting'>, event: StartEvent): Transition {
  // An event of an earlier container, such as its late `die`, says nothing about this start.
  if (event.startId !== status.startId) return unchanged(status);
  switch (event.type) {
    case 'startProgressed':
      return { status: { ...status, phase: event.phase }, effects: [] };
    case 'setupDone':
      return {
        status: {
          state: event.nextEntry === null ? 'ready' : 'working',
          startId: event.startId,
          subagents: [],
          vaultRuns: 0,
        },
        effects: [...nextTurnIf(event.nextEntry !== null), RESET_IDLE],
      };
    default:
      return failStart(status.attempt, event.cause);
  }
}

/** Only a start that waits gets a slot; a second grant would start the container twice. */
function onSlotGranted(status: StatusOf<'starting'>, startId: StartId): Transition {
  return status.phase === 'waiting-for-slot'
    ? {
        status: { ...status, phase: 'creating', startId },
        effects: [{ type: 'startContainer', startId }],
      }
    : unchanged(status);
}

export function fromStarting(status: StatusOf<'starting'>, event: ContainerEvent): Transition {
  switch (event.type) {
    case 'slotGranted':
      return onSlotGranted(status, event.startId);
    case 'entryQueued':
      return onEntry(status, event.kind);
    case 'startProgressed':
    case 'setupDone':
    case 'startFailed':
    case 'containerExited':
      return onStartEvent(status, event);
    default:
      return unchanged(status);
  }
}
