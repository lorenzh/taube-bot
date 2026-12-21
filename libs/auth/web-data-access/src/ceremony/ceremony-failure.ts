import { AUTH_CLIENT_ERROR } from '../auth-client-error.constants';

/** Dismissing the prompt and its timeout both end as a `NotAllowedError` of the browser. */
const CANCELLED_NAMES = new Set(['NotAllowedError', 'AbortError']);

/** The library's `WebAuthnError` code for a second passkey on one authenticator. */
const ALREADY_REGISTERED_CODE = 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED';

/**
 * A property of the error, read without its class: a `DOMException` is no `Error` in every
 * realm, and the library (`WebAuthnError`) is loaded only when a ceremony starts.
 */
function errorProperty(error: unknown, key: 'name' | 'code'): string {
  const value: unknown = typeof error === 'object' && error !== null ? Reflect.get(error, key) : '';
  return typeof value === 'string' ? value : '';
}

/** What went wrong in the browser's passkey prompt, as an error code the app translates. */
export function ceremonyFailureCode(error: unknown): string {
  if (errorProperty(error, 'code') === ALREADY_REGISTERED_CODE) {
    return AUTH_CLIENT_ERROR.alreadyRegistered;
  }
  return CANCELLED_NAMES.has(errorProperty(error, 'name'))
    ? AUTH_CLIENT_ERROR.cancelled
    : AUTH_CLIENT_ERROR.failed;
}
