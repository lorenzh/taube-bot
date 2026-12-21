import { SHARED_ERROR, type SharedErrorCode } from '@taube-bot/shared/contracts';
import { VAULT_ERROR, type VaultErrorCode } from '@taube-bot/vault/contracts';
import * as z from 'zod';
import { AGENT_API_LIMITS } from './agent-api.constants';
import { AGENT_API_ERROR, type AgentApiErrorCode } from './error-codes.constants';

/** Every code an agent call can end with. */
export type AgentApiResponseCode = AgentApiErrorCode | SharedErrorCode | VaultErrorCode;

/** Plain English for the agent that reads it; the code is what a program matches (spec §4.1). */
export const ERROR_MESSAGES = {
  [AGENT_API_ERROR.unauthorized]: 'The container token is missing, invalid or revoked.',
  [AGENT_API_ERROR.forbidden]: 'not allowed: only the agent Taube may do this',
  [AGENT_API_ERROR.notifyLimit]: `At most ${AGENT_API_LIMITS.notifyPerHour} notifications per agent and hour.`,
  [AGENT_API_ERROR.payloadTooLarge]: 'The request is too large.',
  [AGENT_API_ERROR.notAvailable]: 'This command is not available yet.',
  [AGENT_API_ERROR.notFound]: 'No such command.',
  [AGENT_API_ERROR.internal]: 'The server failed on this request.',
  [AGENT_API_ERROR.noToken]: 'No container token found.',
  [AGENT_API_ERROR.unreachable]: 'The server did not answer.',
  [AGENT_API_ERROR.badResponse]: 'The server sent an answer that does not match the contract.',
  [AGENT_API_ERROR.usage]: 'Unknown command or invalid option. Run ta --help.',
  [SHARED_ERROR.invalidInput]: 'The input is invalid.',
  [VAULT_ERROR.notFound]: 'No such vault entry is assigned to this agent.',
  [VAULT_ERROR.nameTaken]: 'An entry with this name exists already.',
  [VAULT_ERROR.fieldNameTaken]: 'An open field cannot have the name of a secret field.',
  [VAULT_ERROR.fieldNotFound]: 'The entry has no secret field of this name.',
  [VAULT_ERROR.valueMissing]: 'A secret field has no value yet.',
  [VAULT_ERROR.keyLost]:
    'The value was sealed with a vault key that is gone; the user sets it again.',
  [VAULT_ERROR.keyMissing]: 'The vault is unavailable: the server has no vault key.',
  [VAULT_ERROR.decryptFailed]: 'A stored value could not be decrypted.',
  [VAULT_ERROR.rulesChanged]: 'The rules of the entry changed meanwhile.',
  [VAULT_ERROR.rulesLocked]:
    'A value is set: only the user changes host, type, programs and open fields.',
  [VAULT_ERROR.interpreterNotAllowed]:
    'Only the user adds a shell or interpreter to the program list.',
  [VAULT_ERROR.interpreterNeedsConfirmation]:
    "Adding a shell or interpreter needs the user's confirmation.",
  [VAULT_ERROR.entryLimit]: 'This agent has the maximum number of vault entries.',
  [VAULT_ERROR.dailyLimit]: 'This agent created the maximum number of entries within 24 hours.',
  [VAULT_ERROR.notRequested]: 'Only a requested entry can be rejected.',
  [VAULT_ERROR.agentNotFound]: 'The agent does not exist any more.',
  [VAULT_ERROR.programNotAllowed]:
    'The program is not on the program list of every vault entry the command uses.',
  [VAULT_ERROR.commandBlocked]:
    'The command is on the blocklist (printenv, env, set, gh auth token, /proc/).',
  [VAULT_ERROR.hostNotAllowed]: 'An argument names a URL of a host the vault entry is not for.',
  [VAULT_ERROR.commandTooLong]: 'The command is too long to be recorded in the audit.',
  [VAULT_ERROR.runLimit]: 'This agent runs the maximum number of vault commands at once.',
  [VAULT_ERROR.runUnavailable]: 'The command cannot run: the agent container is not available.',
  [VAULT_ERROR.runFailed]: 'The command failed in the container; its exit code is unknown.',
  [VAULT_ERROR.runTimeout]: 'The command was stopped at its time limit.',
} as const satisfies Record<AgentApiResponseCode, string>;

/** `{"error": "...", "code": "..."}`: what the server and `ta` print on a failure (spec §4.1). */
export const AgentApiErrorBody = z.object({ error: z.string(), code: z.string() });
export type AgentApiErrorBody = z.infer<typeof AgentApiErrorBody>;

const FALLBACK_MESSAGE = 'The request failed.';

const isKnown = (code: string): code is AgentApiResponseCode => Object.hasOwn(ERROR_MESSAGES, code);

export function errorBodyOf(code: string): AgentApiErrorBody {
  return { error: isKnown(code) ? ERROR_MESSAGES[code] : FALLBACK_MESSAGE, code };
}
