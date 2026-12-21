import {
  AGENT_API_ERROR,
  errorBodyOf,
  type AgentApiErrorBody,
  type AgentApiResponseCode,
} from '@taube-bot/agent-api/contracts';
import { SHARED_ERROR } from '@taube-bot/shared/contracts';
import { VAULT_ERROR } from '@taube-bot/vault/contracts';
import type { Context } from 'hono';

const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const CONFLICT = 409;
const PAYLOAD_TOO_LARGE = 413;
const TOO_MANY_REQUESTS = 429;
const INTERNAL_ERROR = 500;
const NOT_IMPLEMENTED = 501;
const BAD_GATEWAY = 502;
const UNAVAILABLE = 503;
const GATEWAY_TIMEOUT = 504;

/** HTTP status of each code; the body carries the code, which `ta` prints (spec §4.1). */
const STATUS = {
  [AGENT_API_ERROR.unauthorized]: UNAUTHORIZED,
  [AGENT_API_ERROR.forbidden]: FORBIDDEN,
  [AGENT_API_ERROR.notifyLimit]: TOO_MANY_REQUESTS,
  [AGENT_API_ERROR.payloadTooLarge]: PAYLOAD_TOO_LARGE,
  [AGENT_API_ERROR.notAvailable]: NOT_IMPLEMENTED,
  [AGENT_API_ERROR.notFound]: NOT_FOUND,
  [AGENT_API_ERROR.internal]: INTERNAL_ERROR,
  // Client side codes; the server never sends them.
  [AGENT_API_ERROR.noToken]: UNAUTHORIZED,
  [AGENT_API_ERROR.unreachable]: BAD_GATEWAY,
  [AGENT_API_ERROR.badResponse]: BAD_GATEWAY,
  [AGENT_API_ERROR.usage]: BAD_REQUEST,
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
  [VAULT_ERROR.programNotAllowed]: FORBIDDEN,
  [VAULT_ERROR.commandBlocked]: FORBIDDEN,
  [VAULT_ERROR.hostNotAllowed]: FORBIDDEN,
  [VAULT_ERROR.commandTooLong]: PAYLOAD_TOO_LARGE,
  [VAULT_ERROR.runLimit]: TOO_MANY_REQUESTS,
  [VAULT_ERROR.runUnavailable]: UNAVAILABLE,
  [VAULT_ERROR.runFailed]: BAD_GATEWAY,
  // Sent only inside the answer stream, never as a status.
  [VAULT_ERROR.runTimeout]: GATEWAY_TIMEOUT,
} as const satisfies Record<AgentApiResponseCode, number>;

export function errorResponse(c: Context, code: AgentApiResponseCode): Response {
  return c.json<AgentApiErrorBody>(errorBodyOf(code), STATUS[code]);
}

/** A body over its route's cap is refused whole, before it is parsed. */
export function tooLarge(c: Context): Response {
  return errorResponse(c, AGENT_API_ERROR.payloadTooLarge);
}
