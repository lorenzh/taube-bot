import { QUEUE_ERROR, type QueueEntry, type QueueKind } from '@taube-bot/queue/contracts';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import { insertEntry } from './insert-entry';
import { fitsQueue } from './queue-content';
import type { QueueDependencies } from './queue-dependencies';

export interface EnqueueInput {
  /** The caller checks that the agent exists (no foreign key between domains). */
  readonly agentId: AgentId;
  /** `subagent` entries come only through `enqueueFeedback`, which applies their rules. */
  readonly kind: 'message' | 'routine';
  readonly content: string;
}

export type EnqueueError = typeof QUEUE_ERROR.contentTooLarge | typeof QUEUE_ERROR.invalidKind;

const ENQUEUE_KINDS: ReadonlySet<QueueKind> = new Set(['message', 'routine']);

/** Adds a chat message or a routine run; it is due at once. */
export function enqueue(
  deps: QueueDependencies,
  input: EnqueueInput,
): Result<QueueEntry, EnqueueError> {
  if (!ENQUEUE_KINDS.has(input.kind)) return err(QUEUE_ERROR.invalidKind);
  if (!fitsQueue(input.content)) return err(QUEUE_ERROR.contentTooLarge);
  return ok(insertEntry(deps, { ...input, feedbackSession: null, delayMs: 0 }));
}
