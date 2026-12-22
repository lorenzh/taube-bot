import type { TaubeSessionId } from '@taube-bot/shared/contracts';
import type {
  FailureCause,
  QueueEntryKind,
  StartId,
  StartPhase,
  TurnAbortReason,
} from './container-status';

/** Causes of a failed start step; a container that exits on its own sends `containerExited`. */
export type StartFailureCause = Exclude<FailureCause, 'container-exited'>;

/** Ways a container ends that the server did not ask for (launcher events `die` and `oom`). */
export type ExitCause = Extract<FailureCause, 'container-exited' | 'memory'>;

/** Taube's next queue entry for the agent, or `null` when its queue is empty. */
export type NextEntry = QueueEntryKind | null;

/**
 * Something that happened to an agent's container (spec §2.1, §2.2). The container
 * control (T34) turns launcher events, start-script phases, Taube turn events, queue
 * changes and user actions into these; the state machine decides what follows.
 */
export type ContainerEvent =
  | { readonly type: 'liveRequested' }
  /** A queue entry arrived or, for kind `subagent`, fell due (spec §2.3). */
  | { readonly type: 'entryQueued'; readonly kind: QueueEntryKind }
  /** The slot the agent asked for with `requestSlot` is free (spec §8.4). */
  | { readonly type: 'slotGranted'; readonly startId: StartId }
  | {
      readonly type: 'startProgressed';
      readonly startId: StartId;
      readonly phase: Exclude<StartPhase, 'waiting-for-slot' | 'creating'>;
    }
  /** The start script reported `init-fertig` and both setups finished (spec §2.2). */
  | { readonly type: 'setupDone'; readonly startId: StartId; readonly nextEntry: NextEntry }
  | { readonly type: 'startFailed'; readonly startId: StartId; readonly cause: StartFailureCause }
  /** The timer of a `scheduleRetry` effect fired. */
  | { readonly type: 'retryDue' }
  /** The user pressed "Erneut versuchen" (spec §2.1). */
  | { readonly type: 'retryRequested' }
  | { readonly type: 'turnEnded'; readonly nextEntry: NextEntry }
  /** The user pressed "Stopp" or the turn time limit was reached (spec §2.1). */
  | {
      readonly type: 'turnAborted';
      readonly reason: Extract<TurnAbortReason, 'user' | 'time-limit'>;
      readonly nextEntry: NextEntry;
    }
  | { readonly type: 'containerExited'; readonly startId: StartId; readonly cause: ExitCause }
  /** A sub-agent appeared, queued or running (spec §9.5). */
  | { readonly type: 'subagentStarted'; readonly subagent: TaubeSessionId }
  | { readonly type: 'subagentEnded'; readonly subagent: TaubeSessionId }
  | { readonly type: 'subagentTimedOut'; readonly subagent: TaubeSessionId }
  | { readonly type: 'vaultRunStarted' }
  | { readonly type: 'vaultRunEnded' }
  /** The idle timer found the agent idle for its whole idle time (spec §2.1). */
  | { readonly type: 'idleTimeReached' }
  /** Another agent needs the slot of this one (spec §8.4). */
  | { readonly type: 'evicted' };

export type ContainerEventType = ContainerEvent['type'];
