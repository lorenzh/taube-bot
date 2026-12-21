import { SHARED_ERROR, type SharedErrorCode } from '@taube-bot/shared/contracts';
import { VAULT_ERROR, type VaultErrorCode } from '@taube-bot/vault/contracts';
import type { Context } from 'hono';

const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const CONFLICT = 409;
const PAYLOAD_TOO_LARGE = 413;
const TOO_MANY_REQUESTS = 429;
const INTERNAL_ERROR = 500;
const BAD_GATEWAY = 502;
const UNAVAILABLE = 503;
const GATEWAY_TIMEOUT = 504;

/** HTTP status of each code; the body carries the code, which the app translates. */
const STATUS = {
  [SHARED_ERROR.invalidInput]: BAD_REQUEST,
  [VAULT_ERROR.notFound]: NOT_FOUND,
  [VAULT_ERROR.nameTaken]: CONFLICT,
  [VAULT_ERROR.fieldNameTaken]: BAD_REQUEST,
  [VAULT_ERROR.fieldNotFound]: BAD_REQUEST,
  [VAULT_ERROR.valueMissing]: CONFLICT,
  [VAULT_ERROR.keyLost]: CONFLICT,
  [VAULT_ERROR.keyMissing]: UNAVAILABLE,
  [VAULT_ERROR.decryptFailed]: INTERNAL_ERROR,
  [VAULT_ERROR.rulesChanged]: CONFLICT,
  [VAULT_ERROR.rulesLocked]: FORBIDDEN,
  [VAULT_ERROR.interpreterNotAllowed]: FORBIDDEN,
  [VAULT_ERROR.interpreterNeedsConfirmation]: BAD_REQUEST,
  [VAULT_ERROR.entryLimit]: CONFLICT,
  [VAULT_ERROR.dailyLimit]: TOO_MANY_REQUESTS,
  [VAULT_ERROR.notRequested]: CONFLICT,
  [VAULT_ERROR.agentNotFound]: NOT_FOUND,
  // `vault run` codes: the agent API answers them; the app sees them as audit reasons.
  [VAULT_ERROR.programNotAllowed]: FORBIDDEN,
  [VAULT_ERROR.commandBlocked]: FORBIDDEN,
  [VAULT_ERROR.hostNotAllowed]: FORBIDDEN,
  [VAULT_ERROR.commandTooLong]: PAYLOAD_TOO_LARGE,
  [VAULT_ERROR.runLimit]: TOO_MANY_REQUESTS,
  [VAULT_ERROR.runUnavailable]: UNAVAILABLE,
  [VAULT_ERROR.runFailed]: BAD_GATEWAY,
  [VAULT_ERROR.runTimeout]: GATEWAY_TIMEOUT,
} as const satisfies Record<VaultErrorCode | SharedErrorCode, number>;

export type VaultApiErrorCode = keyof typeof STATUS;

export interface VaultErrorBody {
  readonly code: VaultApiErrorCode;
}

export function errorResponse(c: Context, code: VaultApiErrorCode): Response {
  return c.json<VaultErrorBody>({ code }, STATUS[code]);
}

/** A body over the cap is refused whole, before it is parsed. */
export function tooLarge(c: Context): Response {
  return c.json<VaultErrorBody>({ code: SHARED_ERROR.invalidInput }, PAYLOAD_TOO_LARGE);
}
