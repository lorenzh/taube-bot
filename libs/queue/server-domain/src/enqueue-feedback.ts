import {
  FeedbackSession,
  QUEUE_ERROR,
  SUBAGENT_FEEDBACK,
  type QueueEntry,
} from '@taube-bot/queue/contracts';
import type { QueueRow } from '@taube-bot/queue/server-data';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import { insertEntry } from './insert-entry';
import { fitsQueue, joinFeedback } from './queue-content';
import type { QueueDependencies } from './queue-dependencies';
import { toEntry } from './to-entry';

export interface FeedbackInput {
  /** The caller checks that the agent exists (no foreign key between domains). */
  readonly agentId: AgentId;
  /** Chat chain or routine session the sub-agent belongs to (spec §2.3, §9.4). */
  readonly feedbackSession: string;
  /** What the feedback prompt says about the ended sub-agent. */
  readonly content: string;
}

export type FeedbackError =
  | typeof QUEUE_ERROR.invalidFeedbackSession
  | typeof QUEUE_ERROR.contentTooLarge
  | typeof QUEUE_ERROR.turnRunning
  | typeof QUEUE_ERROR.entryWaiting
  | typeof QUEUE_ERROR.feedbackLimit;

/** Why no new entry is made: the end goes into the next prompt's header (spec §2.3). */
function refusal(deps: QueueDependencies, agentId: AgentId): FeedbackError | undefined {
  if (deps.repository.listOfAgent(agentId, 'sent').length > 0) return QUEUE_ERROR.turnRunning;
  const waiting = deps.repository.listOfAgent(agentId, 'waiting');
  return waiting.some(({ kind }) => kind !== 'subagent') ? QUEUE_ERROR.entryWaiting : undefined;
}

/** The session's entry that is not due yet; ends within its 30 s join it. */
function pendingEntry(deps: QueueDependencies, input: FeedbackInput, now: string) {
  return deps.repository
    .listOfAgent(input.agentId, 'waiting')
    .find(
      (row) =>
        row.kind === 'subagent' && row.feedbackSession === input.feedbackSession && row.dueAt > now,
    );
}

function join(deps: QueueDependencies, row: QueueRow, report: string, now: string): QueueEntry {
  const changes = { content: joinFeedback(row.content, report), updatedAt: now };
  // Read as waiting just before, in the same synchronous call: the update applies.
  deps.repository.update(row.requestId, 'waiting', changes);
  return toEntry({ ...row, ...changes });
}

function limitReached(deps: QueueDependencies, agentId: AgentId, now: Date): boolean {
  const since = new Date(now.getTime() - SUBAGENT_FEEDBACK.windowMs).toISOString();
  const entries = deps.repository.countCreatedAfter(agentId, 'subagent', since);
  return entries >= SUBAGENT_FEEDBACK.maxPerWindow;
}

function newEntryError(deps: QueueDependencies, input: FeedbackInput, now: Date) {
  const refused = refusal(deps, input.agentId);
  if (refused !== undefined) return refused;
  if (!fitsQueue(input.content)) return QUEUE_ERROR.contentTooLarge;
  return limitReached(deps, input.agentId, now) ? QUEUE_ERROR.feedbackLimit : undefined;
}

/**
 * A sub-agent ended regularly while the container runs (spec §2.3, §9.5, E48). An end
 * within the 30 s of its session's pending entry always joins it; otherwise a new entry
 * is made, or the result tells why none is: then the end goes into the header of the
 * next prompt or shows only in the app.
 */
export function enqueueFeedback(
  deps: QueueDependencies,
  input: FeedbackInput,
): Result<QueueEntry, FeedbackError> {
  if (!FeedbackSession.safeParse(input.feedbackSession).success) {
    return err(QUEUE_ERROR.invalidFeedbackSession);
  }
  const now = deps.clock.now();
  const pending = pendingEntry(deps, input, now.toISOString());
  if (pending !== undefined) return ok(join(deps, pending, input.content, now.toISOString()));
  const refused = newEntryError(deps, input, now);
  if (refused !== undefined) return err(refused);
  return ok(insertEntry(deps, { ...input, kind: 'subagent', delayMs: SUBAGENT_FEEDBACK.delayMs }));
}
