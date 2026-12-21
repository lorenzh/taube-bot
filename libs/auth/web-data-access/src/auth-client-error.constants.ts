/**
 * Failures that only the browser can have, next to the codes the server sends
 * (`AUTH_ERROR`). Same shape, so the app translates both with `errors.<code>`.
 */
export const AUTH_CLIENT_ERROR = {
  /** The user dismissed the passkey prompt, or it timed out. */
  cancelled: 'auth-client.cancelled',
  /** This browser has no WebAuthn. */
  unsupported: 'auth-client.unsupported',
  /** This authenticator already holds a passkey for the app. */
  alreadyRegistered: 'auth-client.already-registered',
  /** The server did not answer. */
  network: 'auth-client.network',
  /** Too many passkey attempts from this address (HTTP 429). */
  rateLimited: 'auth-client.rate-limited',
  /** Anything else: a refused ceremony, an answer the app cannot read. */
  failed: 'auth-client.failed',
} as const;

export type AuthClientErrorCode = (typeof AUTH_CLIENT_ERROR)[keyof typeof AUTH_CLIENT_ERROR];
