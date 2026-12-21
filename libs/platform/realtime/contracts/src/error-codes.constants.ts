import type { ErrorCatalog, ErrorCode } from '@taube-bot/shared/contracts';

/** Error codes of the WebSocket (spec §11.5). */
export const REALTIME_ERROR = {
  /** The upgrade request has no valid session cookie. */
  unauthenticated: 'realtime.unauthenticated',
  /** `stream` and `lastSeq` of the upgrade request are malformed. */
  invalidResume: 'realtime.invalid-resume',
  /** Close reason: the session of the connection ended (sign-out, expiry, removed passkey). */
  sessionEnded: 'realtime.session-ended',
  /** A published event does not match the schema of its type; it is dropped. */
  invalidEvent: 'realtime.invalid-event',
} as const satisfies ErrorCatalog<'realtime'>;

export type RealtimeErrorCode = ErrorCode<typeof REALTIME_ERROR>;
