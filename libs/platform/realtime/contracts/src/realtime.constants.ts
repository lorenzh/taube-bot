/** Path of the WebSocket on the app port; nginx forwards it with `Upgrade` (spec §11.5). */
export const REALTIME_PATH = '/ws';

/** Spec §11.5: the server sends a heartbeat every 30 s. */
export const HEARTBEAT_INTERVAL_MS = 30_000;

/**
 * Close codes of the server (4000–4999 are free for applications). The client does not
 * reconnect after `sessionEnded`: without a new login every attempt would be refused.
 */
export const REALTIME_CLOSE = {
  sessionEnded: 4401,
  /** The session could not be checked twice in a row; the client reconnects. */
  sessionCheckFailed: 1011,
} as const;

/**
 * Largest event message in UTF-8 bytes, envelope included. The server refuses to publish a
 * larger one, and the client drops a larger message without parsing it.
 */
export const MAX_EVENT_MESSAGE_BYTES = 64 * 1024;

/** Query parameters of the upgrade request that resume a stream after a reconnect. */
export const RESUME_PARAMS = {
  stream: 'stream',
  lastSeq: 'lastSeq',
} as const;
