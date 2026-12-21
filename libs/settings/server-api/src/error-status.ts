import { RUNTIME_ERROR, type RuntimeErrorCode } from '@taube-bot/runtime/contracts/settings';
import { SETTINGS_ERROR, type SettingsErrorCode } from '@taube-bot/settings/contracts';
import { SHARED_ERROR, type SharedErrorCode } from '@taube-bot/shared/contracts';
import type { Context } from 'hono';

const BAD_REQUEST = 400;
const CONFLICT = 409;
const PAYLOAD_TOO_LARGE = 413;
const INTERNAL_ERROR = 500;
const SERVICE_UNAVAILABLE = 503;

/** Codes this API answers with; the body carries the code, which the app translates. */
const STATUS = {
  [SHARED_ERROR.invalidInput]: BAD_REQUEST,
  [RUNTIME_ERROR.invalidMemoryInput]: BAD_REQUEST,
  // The request is fine; the host does not have the memory for it.
  [RUNTIME_ERROR.memoryOverBudget]: CONFLICT,
  [SETTINGS_ERROR.hostUnavailable]: SERVICE_UNAVAILABLE,
  [SETTINGS_ERROR.saveFailed]: INTERNAL_ERROR,
} as const satisfies Partial<
  Record<SharedErrorCode | RuntimeErrorCode | SettingsErrorCode, number>
>;

export type ApiErrorCode = keyof typeof STATUS;

export interface ErrorBody {
  readonly code: ApiErrorCode;
}

export function errorResponse(c: Context, code: ApiErrorCode): Response {
  return c.json<ErrorBody>({ code }, STATUS[code]);
}

/** A body over the limit is refused whole (robustness point 1). */
export function bodyTooLarge(c: Context): Response {
  return c.json<ErrorBody>({ code: SHARED_ERROR.invalidInput }, PAYLOAD_TOO_LARGE);
}
