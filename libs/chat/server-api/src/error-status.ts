import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import type { DiscardError, SendError } from '@taube-bot/chat/server-domain';
import { QUEUE_ERROR } from '@taube-bot/queue/contracts';
import { SHARED_ERROR } from '@taube-bot/shared/contracts';
import type { Context } from 'hono';

const BAD_REQUEST = 400;
const NOT_FOUND = 404;
const CONFLICT = 409;
const CONTENT_TOO_LARGE = 413;

type RouteErrorCode =
  | SendError
  | typeof CHAT_ERROR.sessionBusy
  | DiscardError
  | typeof SHARED_ERROR.invalidInput
  | typeof CHAT_ERROR.messageNotFound
  | typeof CHAT_ERROR.noTurnRunning;

/** HTTP status of each error code the routes answer with; the body carries the code. */
const STATUS = {
  [SHARED_ERROR.invalidInput]: BAD_REQUEST,
  [CHAT_ERROR.agentNotFound]: NOT_FOUND,
  [CHAT_ERROR.sessionNotFound]: NOT_FOUND,
  [CHAT_ERROR.sessionBusy]: CONFLICT,
  [CHAT_ERROR.sessionUnavailable]: CONFLICT,
  [CHAT_ERROR.messageNotFound]: NOT_FOUND,
  [CHAT_ERROR.noTurnRunning]: CONFLICT,
  [CHAT_ERROR.agentDeleting]: CONFLICT,
  [QUEUE_ERROR.notFound]: NOT_FOUND,
  [QUEUE_ERROR.invalidTransition]: CONFLICT,
  [QUEUE_ERROR.contentTooLarge]: CONTENT_TOO_LARGE,
  [QUEUE_ERROR.invalidKind]: BAD_REQUEST,
} as const satisfies Record<RouteErrorCode, number>;

export type ApiErrorCode = keyof typeof STATUS;

export interface ErrorBody {
  readonly code: ApiErrorCode;
}

export function errorResponse(c: Context, code: ApiErrorCode): Response {
  return c.json<ErrorBody>({ code }, STATUS[code]);
}
