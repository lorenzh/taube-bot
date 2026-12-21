import { AGENTS_ERROR, type AgentsErrorCode } from '@taube-bot/agents/contracts';
import { SHARED_ERROR, type SharedErrorCode } from '@taube-bot/shared/contracts';
import type { Context } from 'hono';

const BAD_REQUEST = 400;
const NOT_FOUND = 404;
const CONFLICT = 409;
const INTERNAL_ERROR = 500;

/** HTTP status of each error code; the body carries the code, which the app translates. */
const STATUS = {
  [SHARED_ERROR.invalidInput]: BAD_REQUEST,
  [AGENTS_ERROR.invalidName]: BAD_REQUEST,
  [AGENTS_ERROR.notFound]: NOT_FOUND,
  [AGENTS_ERROR.reservedId]: CONFLICT,
  [AGENTS_ERROR.taubeUndeletable]: CONFLICT,
  [AGENTS_ERROR.turnRunning]: CONFLICT,
  [AGENTS_ERROR.deleteFailed]: INTERNAL_ERROR,
  // Settings that would push a layer over 16 KB are the request's fault (spec §9.3).
  [AGENTS_ERROR.systemRulesTooLarge]: BAD_REQUEST,
  [AGENTS_ERROR.globalInstructionTooLarge]: BAD_REQUEST,
  [AGENTS_ERROR.fileWriteFailed]: INTERNAL_ERROR,
  [AGENTS_ERROR.setupFailed]: INTERNAL_ERROR,
  [AGENTS_ERROR.setupScriptTooLarge]: INTERNAL_ERROR,
  [AGENTS_ERROR.setupTimedOut]: INTERNAL_ERROR,
} as const satisfies Record<AgentsErrorCode | SharedErrorCode, number>;

export type ApiErrorCode = keyof typeof STATUS;

export interface ErrorBody {
  readonly code: ApiErrorCode;
}

export function errorResponse(c: Context, code: ApiErrorCode): Response {
  return c.json<ErrorBody>({ code }, STATUS[code]);
}
