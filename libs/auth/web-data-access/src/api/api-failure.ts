import { HttpErrorResponse } from '@angular/common/http';
import { AUTH_CLIENT_ERROR } from '../auth-client-error.constants';

const NO_ANSWER = 0;
const TOO_MANY_REQUESTS = 429;

/** The `code` field of an error body, as the server and Better Auth send it. */
function bodyCode(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const code: unknown = Reflect.get(body, 'code');
  return typeof code === 'string' ? code : undefined;
}

/**
 * The error code of a failed request: the server's own code when it sent one, otherwise one
 * of `AUTH_CLIENT_ERROR`. Better Auth's built-in codes (`FAILED_TO_…`) are no catalog codes,
 * so they stay a general failure.
 */
export function failureCode(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return AUTH_CLIENT_ERROR.failed;
  if (error.status === NO_ANSWER) return AUTH_CLIENT_ERROR.network;
  if (error.status === TOO_MANY_REQUESTS) return AUTH_CLIENT_ERROR.rateLimited;
  const code = bodyCode(error.error);
  return code?.startsWith('auth.') ? code : AUTH_CLIENT_ERROR.failed;
}
