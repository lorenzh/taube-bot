import type {
  ContainerEffect,
  ContainerEvent,
  ExitCause,
  StatusOf,
} from '@taube-bot/runtime/contracts';
import type { TaubeSessionId } from '@taube-bot/shared/contracts';
import { RESET_IDLE, STOP_CONTAINER, unchanged, type Transition } from './transition-result';

export type RunningStatus = StatusOf<'ready' | 'working'>;

const DISCARD_WAITING_SUBAGENT_ENTRIES = { type: 'discardWaitingSubagentEntries' } as const;

/** A change of what runs beside the turn; every such change counts as activity (§2.1). */
function withActivity(status: RunningStatus, ...effects: ContainerEffect[]): Transition {
  return { status, effects: [...effects, RESET_IDLE] };
}

function without(subagents: readonly TaubeSessionId[], subagent: TaubeSessionId) {
  return subagents.filter((running) => running !== subagent);
}

/** A snapshot after a server restart reports running sub-agents again (spec §2.4). */
function including(subagents: readonly TaubeSessionId[], subagent: TaubeSessionId) {
  return subagents.includes(subagent) ? [...subagents] : [...subagents, subagent];
}

/** Whether something besides the main agent keeps the container busy (spec §2.1). */
export function hasActivityBesideTurn(status: RunningStatus): boolean {
  return status.subagents.length > 0 || status.vaultRuns > 0;
}

/**
 * The container ended on its own: the turn and every sub-agent are aborted without feedback,
 * and a `subagent` entry waiting behind the turn can no longer run (spec §2.1, §2.3).
 * No automatic retry follows (spec §2.2).
 */
export function failRun(status: RunningStatus, cause: ExitCause): Transition {
  const working = status.state === 'working';
  const effects: ContainerEffect[] = [
    ...(working ? [{ type: 'abortRunningTurn', reason: cause } as const] : []),
    ...(status.subagents.length > 0
      ? [{ type: 'abortSubagents', subagents: status.subagents } as const]
      : []),
    ...(working ? [DISCARD_WAITING_SUBAGENT_ENTRIES] : []),
    STOP_CONTAINER,
  ];
  return { status: { state: 'error', cause, during: 'run', nextAttempt: null }, effects };
}

/** Events that `ready` and `working` handle alike: sub-agents and `vault run` (spec §2.1). */
export function fromRunning(status: RunningStatus, event: ContainerEvent): Transition {
  switch (event.type) {
    case 'liveRequested':
      return withActivity(status);
    case 'subagentStarted':
      return withActivity({ ...status, subagents: including(status.subagents, event.subagent) });
    case 'subagentEnded':
      return withActivity({ ...status, subagents: without(status.subagents, event.subagent) });
    case 'subagentTimedOut':
      // A sub-agent being stopped no longer counts as activity, even if the stop fails (§9.5).
      return withActivity(
        { ...status, subagents: without(status.subagents, event.subagent) },
        { type: 'stopSubagent', subagent: event.subagent },
      );
    case 'vaultRunStarted':
      return withActivity({ ...status, vaultRuns: status.vaultRuns + 1 });
    case 'vaultRunEnded':
      // A snapshot after a restart can report an end the server already counted (§2.4).
      return withActivity({ ...status, vaultRuns: Math.max(0, status.vaultRuns - 1) });
    case 'containerExited':
      // The late `die` of the container before a restart is not this container's end.
      return event.startId === status.startId ? failRun(status, event.cause) : unchanged(status);
    default:
      return unchanged(status);
  }
}
