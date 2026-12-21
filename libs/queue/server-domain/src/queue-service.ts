import type { QueueEntry } from '@taube-bot/queue/contracts';
import type { QueueRow } from '@taube-bot/queue/server-data';
import type { AgentId, RequestId, Result, TaubeSessionId } from '@taube-bot/shared/contracts';
import { changeStatus, type ChangeStatusError } from './change-status';
import { enqueueFeedback, type FeedbackInput, type FeedbackRefusal } from './enqueue-feedback';
import { insertEntry } from './insert-entry';
import type { QueueDependencies } from './queue-dependencies';
import { toEntry } from './to-entry';

export interface EnqueueInput {
  readonly agentId: AgentId;
  /** `subagent` entries come only through `enqueueFeedback`, which applies their rules. */
  readonly kind: 'message' | 'routine';
  readonly content: string;
}

export type StatusResult = Result<QueueEntry, ChangeStatusError>;

/** The queue of main-agent turns, one per agent, first in first out (spec §2.3). */
export interface QueueService {
  /** Adds a chat message or a routine run; it is due at once. */
  enqueue(input: EnqueueInput): QueueEntry;
  /** A sub-agent ended regularly while the container runs (spec §2.3, §9.5). */
  enqueueFeedback(input: FeedbackInput): Result<QueueEntry, FeedbackRefusal>;
  /**
   * The agent's next due entry, in the order entries fall due. `undefined` while one of its
   * entries is `sent`: at most one main-agent turn runs per agent.
   */
  next(agentId: AgentId): QueueEntry | undefined;
  /** Waiting entries of the agent in queue order, due or not, for the chat. */
  listWaiting(agentId: AgentId): QueueEntry[];
  /** Entries `sent` of all agents, to find their runs again after a restart (spec §2.4). */
  listSent(): QueueEntry[];
  findByRequestId(requestId: RequestId): QueueEntry | undefined;
  findByTaubeSessionId(taubeSessionId: TaubeSessionId): QueueEntry | undefined;
  /** Taube registered the run of a waiting entry. */
  markSent(requestId: RequestId, taubeSessionId: TaubeSessionId): StatusResult;
  /** Taube reported the run's end. */
  markDone(requestId: RequestId): StatusResult;
  /** Taube reported the run as failed. */
  markFailed(requestId: RequestId): StatusResult;
  /** The user discards a waiting entry. */
  discard(requestId: RequestId): StatusResult;
  /** Discards every waiting entry of the agent and returns them. */
  discardWaiting(agentId: AgentId): QueueEntry[];
  /**
   * Discards the agent's due `subagent` entries; call it when one falls due while the
   * container is neither ready nor working, since they never start it (spec §2.3).
   */
  discardDueFeedback(agentId: AgentId): QueueEntry[];
  /** Hook for the agents domain's `onDelete`: discards the agent's waiting entries. */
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
  const now = () => clock.now().toISOString();
  const discardWaiting = (agentId: AgentId) => discardAll(deps, waiting(agentId));
  return {
    enqueue: (input) => insertEntry(deps, { ...input, feedbackSession: null, delayMs: 0 }),
    enqueueFeedback: (input) => enqueueFeedback(deps, input),
    next(agentId) {
      if (repository.listOfAgent(agentId, 'sent').length > 0) return undefined;
      const time = now();
      return waiting(agentId).find(({ dueAt }) => dueAt <= time);
    },
    listWaiting: waiting,
    listSent: () => repository.listByStatus('sent').map(toEntry),
    findByRequestId: (requestId) => entryOf(repository.findByRequestId(requestId)),
    findByTaubeSessionId: (taubeSessionId) =>
      entryOf(repository.findByTaubeSessionId(taubeSessionId)),
    markSent: (requestId, taubeSessionId) =>
      changeStatus(deps, requestId, 'sent', { taubeSessionId }),
    markDone: (requestId) => changeStatus(deps, requestId, 'done'),
    markFailed: (requestId) => changeStatus(deps, requestId, 'failed'),
    discard: (requestId) => changeStatus(deps, requestId, 'discarded'),
    discardWaiting,
    discardDueFeedback(agentId) {
      const time = now();
      const due = waiting(agentId).filter(
        ({ kind, dueAt }) => kind === 'subagent' && dueAt <= time,
      );
      return discardAll(deps, due);
    },
    onAgentDeleted: (agentId) => {
      discardWaiting(agentId);
    },
  };
}
