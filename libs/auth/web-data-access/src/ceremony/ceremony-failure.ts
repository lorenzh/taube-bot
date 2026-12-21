import { WebAuthnError } from '@simplewebauthn/browser';
import { AUTH_CLIENT_ERROR } from '../auth-client-error.constants';

/** Dismissing the prompt and its timeout both end as a `NotAllowedError` of the browser. */
const CANCELLED_NAMES = new Set(['NotAllowedError', 'AbortError']);

/** A `DOMException` is no `Error` in every realm, so the name is read, not the class. */
function errorName(error: unknown): string {
  const name: unknown =
    typeof error === 'object' && error !== null ? Reflect.get(error, 'name') : '';
  return typeof name === 'string' ? name : '';
}

/** What went wrong in the browser's passkey prompt, as an error code the app translates. */
export function ceremonyFailureCode(error: unknown): string {
  if (
    error instanceof WebAuthnError &&
    error.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED'
  ) {
    return AUTH_CLIENT_ERROR.alreadyRegistered;
  }
  return CANCELLED_NAMES.has(errorName(error))
    ? AUTH_CLIENT_ERROR.cancelled
    : AUTH_CLIENT_ERROR.failed;
}
