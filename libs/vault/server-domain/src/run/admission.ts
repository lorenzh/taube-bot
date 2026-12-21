import { COMMAND_TOO_LONG } from '@taube-bot/audit/contracts';
import type { AuditLog } from '@taube-bot/audit/server-domain';
import { err, ok, type AgentId, type Result, type VaultEntryId } from '@taube-bot/shared/contracts';
import { VAULT_ERROR, VAULT_RUN_LIMITS, type VaultRunInput } from '@taube-bot/vault/contracts';
import { recorded } from '../audit-events';
import type { ReleasedSecret, ReleaseError, SecretRef } from '../release';
import { refusalOf, type CommandRefusal } from './command-checks';
import { fitsAudit, rejectedEvent, type RunAttribution } from './run-audit';

export type VaultRunError =
  | ReleaseError
  | CommandRefusal
  | typeof VAULT_ERROR.commandTooLong
  | typeof VAULT_ERROR.runLimit
  | typeof VAULT_ERROR.runUnavailable
  | typeof VAULT_ERROR.runFailed;

/** A reference of the command with where its value goes: a variable or stdin. */
export type RunRef = SecretRef & {
  readonly target: { readonly kind: 'env'; readonly variable: string } | { readonly kind: 'stdin' };
};
export type RunSecret = ReleasedSecret<RunRef>;

/** A command that passed every check, with its values (spec §5.3 step 2). */
export interface Admission {
  readonly secrets: readonly RunSecret[];
  /** The entry the run's audit events belong to: the first one the command names. */
  readonly entryId: VaultEntryId | null;
}

export interface AdmissionDependencies {
  readonly release: (
    agentId: AgentId,
    refs: readonly RunRef[],
  ) => Result<RunSecret[], ReleaseError>;
  readonly audit: Pick<AuditLog, 'append'>;
  /** Runs of the agent that have not ended. */
  readonly runningOf: (agentId: AgentId) => number;
}

export interface RunRequest extends RunAttribution {
  readonly input: VaultRunInput;
}

/** `--env` bindings first, then `--stdin`, in the order the command names them. */
export function refsOf({ env, stdin }: VaultRunInput): RunRef[] {
  const refs: RunRef[] = env.map(({ variable, entry, field }) => ({
    entry,
    field,
    target: { kind: 'env', variable },
  }));
  if (stdin === null) return refs;
  return [...refs, { entry: stdin.entry, field: stdin.field, target: { kind: 'stdin' } }];
}

interface Rejection<Code> {
  readonly reason: string;
  readonly code: Code;
  readonly entryId: VaultEntryId | null;
}

/** "Abgelehnt" in the audit (spec §5.3 step 3), then the error for the agent. */
export function rejectRun<Code extends VaultRunError>(
  audit: Pick<AuditLog, 'append'>,
  request: RunRequest,
  { reason, code, entryId }: Rejection<Code>,
): Result<never, Code> {
  recorded(audit.append(rejectedEvent(request, request.input, reason, entryId)));
  return err(code);
}

/** Why the run cannot start before any value is released. */
function earlyRefusal(deps: AdmissionDependencies, { agentId, input }: RunRequest) {
  if (!fitsAudit(input)) return { reason: COMMAND_TOO_LONG, code: VAULT_ERROR.commandTooLong };
  if (deps.runningOf(agentId) >= VAULT_RUN_LIMITS.concurrentPerAgent) {
    return { reason: VAULT_ERROR.runLimit, code: VAULT_ERROR.runLimit };
  }
  return undefined;
}

/**
 * Spec §5.3 steps 2 and 3, all synchronous: limits, then `release` (assignment, state, key),
 * then blocklist, program list and host. A refusal is audited "Abgelehnt" with its reason
 * and drops the released values. On success the caller must start `exec` without awaiting
 * anything first, so the assignment checked here still holds when the program starts.
 */
export function admit(
  deps: AdmissionDependencies,
  request: RunRequest,
): Result<Admission, VaultRunError> {
  const refuse = <Code extends VaultRunError>(
    reason: string,
    code: Code,
    entryId: VaultEntryId | null = null,
  ) => rejectRun(deps.audit, request, { reason, code, entryId });
  const early = earlyRefusal(deps, request);
  if (early !== undefined) return refuse(early.reason, early.code);
  const released = deps.release(request.agentId, refsOf(request.input));
  if (!released.ok) return refuse(released.code, released.code);
  // The input names at least one value, so there is a first entry.
  const entryId = released.value[0]?.entryId ?? null;
  const refusal = refusalOf(request.input, released.value);
  if (refusal !== undefined) return refuse(refusal, refusal, entryId);
  return ok({ secrets: released.value, entryId });
}
