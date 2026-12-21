import { AgentId, RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { FEEDBACK_SESSION_MAX_LENGTH, QUEUE_KINDS, QUEUE_STATUSES } from './queue.constants';

export const QueueKind = z.enum(QUEUE_KINDS);
export type QueueKind = z.infer<typeof QueueKind>;

export const QueueStatus = z.enum(QUEUE_STATUSES);
export type QueueStatus = z.infer<typeof QueueStatus>;

/** Chat chain or routine session that a `subagent` entry reports to (spec §2.3, §9.4). */
export const FeedbackSession = z.string().min(1).max(FEEDBACK_SESSION_MAX_LENGTH);

const UtcTime = z.iso.datetime();

/** A queue entry as the API and the realtime events carry it. Times are UTC ISO strings. */
export const QueueEntry = z.object({
  /** The entry's ID; the server dispatches its turn with it as Taube's `--request-id`. */
  requestId: RequestId,
  agentId: AgentId,
  kind: QueueKind,
  /** The prompt text: the user's message, the routine's prompt or the sub-agent feedback. */
  content: z.string(),
  status: QueueStatus,
  /** Set for `subagent` entries only. */
  feedbackSession: FeedbackSession.nullable(),
  /** The Taube run of the turn, known once the entry is `sent`. */
  taubeSessionId: TaubeSessionId.nullable(),
  /** From this time on the entry can be sent; for `message` and `routine` its creation. */
  dueAt: UtcTime,
  createdAt: UtcTime,
  updatedAt: UtcTime,
});
export type QueueEntry = z.infer<typeof QueueEntry>;
