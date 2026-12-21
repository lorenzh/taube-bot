import type { QueueEntry } from '@taube-bot/queue/contracts';
import type { QueueRow } from '@taube-bot/queue/server-data';
import type { AgentId, RequestId, Result, TaubeSessionId } from '@taube-bot/shared/contracts';
import { changeStatus, updateFrom, type StatusResult } from './change-status';
import { claimNext, type ClaimOptions } from './claim-next';
import { enqueue, type EnqueueError, type EnqueueInput } from './enqueue';
import { enqueueFeedback, type FeedbackError, type FeedbackInput } from './enqueue-feedback';
import type { QueueDependencies } from './queue-dependencies';
import { toEntry } from './to-entry';

/**
 * The queue of main-agent turns, one per agent, first in first out (spec §2.3).
 *
 * A turn starts with `claimNext`, which sets the entry to `sent` at once; the caller then
 * dispatches it with the request ID as Taube's `--request-id` and records the run with
 * `attachSession`. A failed dispatch is closed with `markFailed`. A `sent` entry is never
 * discarded. When the container is neither ready nor working, call `discardDueFeedback`
 * first, then `claimNext(agentId, { containerRunning: false })`: due `subagent` entries are
 * discarded, and a waiting `message` or `routine` entry starts the container.
 */
export interface QueueService {
  enqueue(input: EnqueueInput): Result<QueueEntry, EnqueueError>;
  /** A sub-agent ended regularly while the container runs (spec §2.3, §9.5). */
  enqueueFeedback(input: FeedbackInput): Result<QueueEntry, FeedbackError>;
  /**
   * Sets the agent's next due entry to `sent` and returns it, in the order entries fall
   * due. `undefined` while one of its entries is `sent` (one main-agent turn per agent) or
   * nothing is due. Without a running container it never returns a `subagent` entry.
   */
  claimNext(agentId: AgentId, options: ClaimOptions): QueueEntry | undefined;
  /** Records the Taube run of a claimed entry once `taube dispatch --detach` registered it. */
  attachSession(requestId: RequestId, taubeSessionId: TaubeSessionId): StatusResult;
  /** Waiting entries of the agent in queue order, due or not, for the chat. */
  listWaiting(agentId: AgentId): QueueEntry[];
  /** The first `limit` waiting entries in queue order and the number of all waiting ones. */
  waitingPage(agentId: AgentId, limit: number): { entries: QueueEntry[]; total: number };
  /** Entries `sent` of all agents, to find their runs again after a restart (spec §2.4). */
  listSent(): QueueEntry[];
  /** Also finds a claimed entry without a Taube session ID: the request ID names its run. */
  findByRequestId(requestId: RequestId): QueueEntry | undefined;
  findByTaubeSessionId(taubeSessionId: TaubeSessionId): QueueEntry | undefined;
  /** Taube reported the run's end. */
  markDone(requestId: RequestId): StatusResult;
  /** Taube reported the run as failed, or its dispatch failed. */
  markFailed(requestId: RequestId): StatusResult;
  /** The user discards a waiting entry. */
  discard(requestId: RequestId): StatusResult;
  /** Discards every waiting entry of the agent and returns them. */
  discardWaiting(agentId: AgentId): QueueEntry[];
  /**
   * Discards the agent's due `subagent` entries; call it when the container is neither
   * ready nor working, since they never start it (spec §2.3).
   */
  discardDueFeedback(agentId: AgentId): QueueEntry[];
  /**
   * Hook for the agents domain's `onDelete`: deletes every entry of the agent, since a new
   * agent may get the same ID and must not inherit its turn or its feedback count.
   */
  readonly onAgentDeleted: (agentId: AgentId) => void;
}

const entryOf = (row: QueueRow | undefined) => (row === undefined ? undefined : toEntry(row));

function discardAll(deps: QueueDependencies, entries: readonly QueueEntry[]): QueueEntry[] {
  return entries.flatMap((entry) => {
    const discarded = changeStatus(deps, entry.requestId, 'discarded');
    return discarded.ok ? [discarded.value] : [];
  });
}

export function createQueueService(deps: QueueDependencies): QueueService {
  const { repository, clock } = deps;
  const waiting = (agentId: AgentId) => repository.listOfAgent(agentId, 'waiting').map(toEntry);
  return {
    enqueue: (input) => enqueue(deps, input),
    enqueueFeedback: (input) => enqueueFeedback(deps, input),
    claimNext: (agentId, options) => claimNext(deps, agentId, options),
    attachSession: (requestId, taubeSessionId) =>
      updateFrom(deps, requestId, 'sent', { taubeSessionId }),
    listWaiting: waiting,
    waitingPage: (agentId, limit) => ({
      entries: repository.listOfAgent(agentId, 'waiting', limit).map(toEntry),
      total: repository.countOfAgent(agentId, 'waiting'),
    }),
    listSent: () => repository.listByStatus('sent').map(toEntry),
    findByRequestId: (requestId) => entryOf(repository.findByRequestId(requestId)),
    findByTaubeSessionId: (taubeSessionId) =>
      entryOf(repository.findByTaubeSessionId(taubeSessionId)),
    markDone: (requestId) => changeStatus(deps, requestId, 'done'),
    markFailed: (requestId) => changeStatus(deps, requestId, 'failed'),
    discard: (requestId) => changeStatus(deps, requestId, 'discarded'),
    discardWaiting: (agentId) => discardAll(deps, waiting(agentId)),
    discardDueFeedback(agentId) {
      const now = clock.now().toISOString();
      const due = waiting(agentId).filter(({ kind, dueAt }) => kind === 'subagent' && dueAt <= now);
      return discardAll(deps, due);
    },
    onAgentDeleted: (agentId) => repository.removeAgent(agentId),
  };
}
