/**
 * Kinds of queue entries (spec §2.3): a chat message of the user, a routine run and the
 * feedback turn after sub-agents ended. The spec calls them `nachricht`, `routine` and
 * `subagent`.
 */
export const QUEUE_KINDS = ['message', 'routine', 'subagent'] as const;

/**
 * Status of a queue entry (spec §2.3); the spec calls them `wartet`, `gesendet`, `fertig`,
 * `fehlgeschlagen` and `verworfen`. `sent` means the turn was claimed for dispatch; the
 * Taube session ID follows with `attachSession` once Taube registered the run. `failed`
 * means Taube reported the run as failed or its dispatch failed. A start error of the
 * container changes no status.
 */
export const QUEUE_STATUSES = ['waiting', 'sent', 'done', 'failed', 'discarded'] as const;

/**
 * Whether an entry of the kind starts a stopped container or one in `error` (spec §2.1,
 * §2.3). A `subagent` entry never does: it runs only while the container is ready or working.
 */
export const STARTS_CONTAINER = {
  message: true,
  routine: true,
  subagent: false,
} as const satisfies Record<(typeof QUEUE_KINDS)[number], boolean>;

/** Rules of `subagent` entries (spec §2.3, §9.5, E48). */
export const SUBAGENT_FEEDBACK = {
  /** An entry falls due this long after the first end; later ends of its session join it. */
  delayMs: 30_000,
  /** At most this many entries per agent within `windowMs`; further ends show only in the app. */
  maxPerWindow: 10,
  windowMs: 60 * 60_000,
} as const;

/** Largest content of an entry in UTF-8 bytes: a message, a routine prompt or bundled feedback. */
export const QUEUE_CONTENT_MAX_BYTES = 64 * 1024;

/** Longest ID of the chat chain or routine session a `subagent` entry reports to. */
export const FEEDBACK_SESSION_MAX_LENGTH = 200;
