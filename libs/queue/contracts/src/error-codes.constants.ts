import type { ErrorCatalog, ErrorCode } from '@taube-bot/shared/contracts';

export const QUEUE_ERROR = {
  notFound: 'queue.not-found',
  /** Content over `QUEUE_CONTENT_MAX_BYTES`. */
  contentTooLarge: 'queue.content-too-large',
  /** `enqueue` takes `message` and `routine`; only `enqueueFeedback` makes `subagent` entries. */
  invalidKind: 'queue.invalid-kind',
  /** The feedback session is empty or longer than `FEEDBACK_SESSION_MAX_LENGTH`. */
  invalidFeedbackSession: 'queue.invalid-feedback-session',
  /** The status change is not allowed from the entry's current status (spec §2.3). */
  invalidTransition: 'queue.invalid-transition',
  /** A main-agent turn runs, so a sub-agent end goes into the next prompt's header (§2.3). */
  turnRunning: 'queue.turn-running',
  /** A `message` or `routine` entry waits; its prompt's header names the sub-agent (§2.3). */
  entryWaiting: 'queue.entry-waiting',
  /** The agent had 10 `subagent` entries in the last hour; the end shows only in the app. */
  feedbackLimit: 'queue.feedback-limit',
} as const satisfies ErrorCatalog<'queue'>;

export type QueueErrorCode = ErrorCode<typeof QUEUE_ERROR>;
