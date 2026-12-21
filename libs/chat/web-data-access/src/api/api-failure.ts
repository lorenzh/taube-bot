import { HttpErrorResponse } from '@angular/common/http';
import { CHAT_CLIENT_ERROR } from '../chat-client-error.constants';

const NO_ANSWER = 0;

/** A catalog code: the domain, a dot and a dash-separated name (`chat.agent-deleting`). */
const CATALOG_CODE = /^[a-z]+\.[a-z-]+$/;

/** The `code` field of an error body, as the server's routes send it. */
function bodyCode(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const code: unknown = Reflect.get(body, 'code');
  return typeof code === 'string' && CATALOG_CODE.test(code) ? code : undefined;
}

/**
 * The error code of a failed request: the server's own code when it sent one, otherwise one
 * of `CHAT_CLIENT_ERROR`. An unknown code still reaches the app, which then shows
 * `errors.unknown` with it.
 */
export function failureCode(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return CHAT_CLIENT_ERROR.failed;
  if (error.status === NO_ANSWER) return CHAT_CLIENT_ERROR.network;
  return bodyCode(error.error) ?? CHAT_CLIENT_ERROR.failed;
}
