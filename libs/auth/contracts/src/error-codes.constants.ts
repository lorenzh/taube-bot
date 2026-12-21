import type { ErrorCatalog, ErrorCode } from '@taube-bot/shared/contracts';

export const AUTH_ERROR = {
  /** No valid session cookie: the app shows the login. */
  unauthenticated: 'auth.unauthenticated',
  /** The setup token is missing, unknown, used or older than 30 min (spec §11.4). */
  setupTokenInvalid: 'auth.setup-token-invalid',
  /** The last passkey cannot be removed (spec §11.4). */
  lastPasskey: 'auth.last-passkey',
  passkeyNotFound: 'auth.passkey-not-found',
  deviceNotFound: 'auth.device-not-found',
} as const satisfies ErrorCatalog<'auth'>;

export type AuthErrorCode = ErrorCode<typeof AUTH_ERROR>;
