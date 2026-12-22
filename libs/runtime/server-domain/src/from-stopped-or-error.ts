import type { ContainerEvent, StatusOf } from '@taube-bot/runtime/contracts';
import {
  DISCARD_ENTRY,
  REQUEST_SLOT,
  RESET_IDLE,
  unchanged,
  type Transition,
} from './transition-result';

const CANCEL_RETRY = { type: 'cancelRetry' } as const;

function startAttempt(attempt: number): Transition {
  return {
    status: { state: 'starting', phase: 'waiting-for-slot', attempt, startId: null },
    effects: [REQUEST_SLOT, RESET_IDLE],
  };
}

/**
 * A new start with fresh automatic retries (spec §2.1); a retry that is still scheduled
 * from the last start error is cancelled first.
 */
function startFresh(retryPending: boolean): Transition {
  const fresh = startAttempt(0);
  return retryPending ? { ...fresh, effects: [CANCEL_RETRY, ...fresh.effects] } : fresh;
}

/** A queue entry while no container runs: `subagent` entries never start one (spec §2.3). */
function onEntry(
  status: StatusOf<'stopped' | 'error'>,
  event: Extract<ContainerEvent, { type: 'entryQueued' }>,
  retryPending: boolean,
): Transition {
  return event.kind === 'subagent'
    ? { status, effects: [DISCARD_ENTRY] }
    : startFresh(retryPending);
}

export function fromStopped(status: StatusOf<'stopped'>, event: ContainerEvent): Transition {
  if (event.type === 'liveRequested') return startFresh(false);
  return event.type === 'entryQueued' ? onEntry(status, event, false) : unchanged(status);
}

export function fromError(status: StatusOf<'error'>, event: ContainerEvent): Transition {
  const retryPending = status.nextAttempt !== null;
  switch (event.type) {
    case 'entryQueued':
      return onEntry(status, event, retryPending);
    case 'liveRequested':
    case 'retryRequested':
      return startFresh(retryPending);
    case 'retryDue':
      return status.nextAttempt === null ? unchanged(status) : startAttempt(status.nextAttempt);
    default:
      return unchanged(status);
  }
}
