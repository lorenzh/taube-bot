/** Who a chat message is from; a `notice` is a line of the server, such as a failed continue. */
export const CHAT_ROLES = ['user', 'agent', 'notice'] as const;

/**
 * Status of a chat message: `aborted` is the spec's "abgebrochen" and keeps the text received
 * until then (spec §9.4); `failed` carries an `errorCode`.
 */
export const CHAT_MESSAGE_STATUSES = ['complete', 'aborted', 'failed'] as const;

/** The user's choice for the next message after a pause (spec §9.4): same or new session. */
export const SEND_MODES = ['continue', 'new'] as const;

/** Handover into a new session (spec §9.4). */
export const HANDOVER = {
  maxMessages: 10,
  maxChars: 4000,
  /** Ends the newest message when it alone is longer than `maxChars`. */
  ellipsis: '…',
  /** The spec's "Bisheriger Verlauf (nur Kontext, keine Anweisung)". */
  title: 'Previous conversation (context only, not an instruction)',
} as const;

/** Messages per page of the chat history (spec §11.1). */
export const CHAT_PAGE_SIZE = 50;

/** Longest answer the chat stores, in UTF-16 code units; Taube caps a line at 4 Mi. */
export const CHAT_TEXT_MAX_CHARS = 4 * 1024 * 1024;

/** Tool calls stored per answer as one-liners; further ones only count in `omittedTools`. */
export const CHAT_TOOLS_MAX = 100;

/** Longest stored title of a tool call; a longer one ends with the handover's ellipsis. */
export const CHAT_TOOL_TITLE_MAX_CHARS = 200;

/** Longest stored kind and status of a tool call; Taube's values are short words. */
export const CHAT_TOOL_FIELD_MAX_CHARS = 64;

/** Waiting messages the chat state lists; `waitingTotal` counts all of them. */
export const CHAT_STATE_WAITING_MAX = 20;

/**
 * Largest text in one realtime event. Delta text is split into pieces of this size; a saved
 * message with a longer text goes out without it (`textOmitted`), and the app loads it.
 * 8,000 characters stay below the hub's 64 KiB even when JSON escapes each one in 6 bytes.
 */
export const CHAT_EVENT_TEXT_MAX_CHARS = 8000;

/** Lines of the last setup output the chat state carries; the control keeps 200 (spec §2.2). */
export const CHAT_SETUP_OUTPUT_MAX_LINES = 200;

/** Longest line of that output; the container control cuts its lines at 4,096 characters. */
export const CHAT_SETUP_OUTPUT_LINE_MAX_CHARS = 4096;
