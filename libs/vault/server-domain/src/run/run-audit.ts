import {
  AUDIT_EVENT_TYPE,
  AUDIT_LIMITS,
  type AuditLink,
  type VaultRunId,
} from '@taube-bot/audit/contracts';
import type { AppendableEventInput } from '@taube-bot/audit/server-domain';
import type { AgentId, VaultEntryId } from '@taube-bot/shared/contracts';
import type { VaultRunInput } from '@taube-bot/vault/contracts';

type EventOf<Type extends AppendableEventInput['type']> = Extract<
  AppendableEventInput,
  { type: Type }
>;

/** Who ran the command and where a tap on its events jumps (spec §6). */
export interface RunAttribution {
  readonly agentId: AgentId;
  /** Turn of the main agent, when one runs; `null` otherwise. */
  readonly link: AuditLink | null;
}

/** The command as the audit stores it: names of variables and fields, never a value. */
function commandOf(input: VaultRunInput) {
  const { argv, cwd, env, stdin } = input;
  return {
    argv: [...argv],
    cwd,
    env: env.map(({ variable, entry, field }) => ({ variable, entry, field })),
    stdin: stdin === null ? null : { entry: stdin.entry, field: stdin.field },
  };
}

/** Whether the audit can store the command whole (`AUDIT_LIMITS`); it never cuts one. */
export function fitsAudit({ argv }: VaultRunInput): boolean {
  const bytes = argv.reduce((sum, arg) => sum + Buffer.byteLength(arg, 'utf8'), 0);
  return argv.length <= AUDIT_LIMITS.argvItems && bytes <= AUDIT_LIMITS.argvBytes;
}

function common(
  { agentId, link }: RunAttribution,
  input: VaultRunInput,
  vaultEntryId: VaultEntryId | null,
) {
  return { actor: agentId, agentId, vaultEntryId, taubeSessionId: input.dispatcher, link };
}

export function startedEvent(
  by: RunAttribution,
  input: VaultRunInput,
  runId: VaultRunId,
  vaultEntryId: VaultEntryId | null,
): EventOf<'run-started'> {
  return {
    ...common(by, input, vaultEntryId),
    type: AUDIT_EVENT_TYPE.runStarted,
    payload: { runId, ...commandOf(input) },
  };
}

export interface RunEnd {
  readonly exitCode: number;
  readonly durationMs: number;
  readonly outputTruncated: boolean;
}

export function finishedEvent(
  started: EventOf<'run-started'>,
  end: RunEnd,
): EventOf<'run-finished'> {
  const { actor, agentId, vaultEntryId, taubeSessionId, link, payload } = started;
  return {
    actor,
    agentId,
    vaultEntryId,
    taubeSessionId,
    link,
    type: AUDIT_EVENT_TYPE.runFinished,
    payload: { runId: payload.runId, ...end },
  };
}

/**
 * "Abgelehnt" (spec §5.3 step 3) with the reason. A command over `AUDIT_LIMITS` keeps only
 * its program, since the whole command does not fit.
 */
export function rejectedEvent(
  by: RunAttribution,
  input: VaultRunInput,
  reason: string,
  vaultEntryId: VaultEntryId | null,
): EventOf<'run-rejected'> {
  const command = commandOf(input);
  const argv = fitsAudit(input) ? command.argv : command.argv.slice(0, 1);
  return {
    ...common(by, input, vaultEntryId),
    type: AUDIT_EVENT_TYPE.runRejected,
    payload: { ...command, argv, reason },
  };
}
