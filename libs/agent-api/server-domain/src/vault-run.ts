import type { AuditLink } from '@taube-bot/audit/contracts';
import { err, type AgentId, type Result } from '@taube-bot/shared/contracts';
import { VAULT_ERROR, type VaultRunInput } from '@taube-bot/vault/contracts';
import type { VaultRunError, VaultRunStream } from '@taube-bot/vault/server-domain';
import type { AgentApiDependencies } from './agent-api-dependencies';
import { turnOf } from './turn-of';

export type VaultRunAnswer = Result<VaultRunStream, VaultRunError | typeof VAULT_ERROR.keyMissing>;

/**
 * Where the run's audit events link (spec §6): the turn of the main agent that runs now.
 * The Taube session of the events is `TAUBE_DISPATCHER` from the request (L23); a link to a
 * sub-agent's card needs the sub-agents domain and is not made here.
 */
function linkOf(deps: Pick<AgentApiDependencies, 'queue'>, agentId: AgentId): AuditLink | null {
  const turn = turnOf(deps.queue, agentId);
  return turn.taubeSessionId === null ? null : { kind: 'turn', turnId: turn.turnId };
}

/** `ta vault run` (spec §5.3) for the agent of the token; `signal` aborts when `ta` leaves. */
export function runInVault(
  deps: Pick<AgentApiDependencies, 'queue' | 'vaultRunner'>,
  agentId: AgentId,
  input: VaultRunInput,
  signal: AbortSignal,
): Promise<VaultRunAnswer> {
  const runner = deps.vaultRunner;
  if (runner === undefined) return Promise.resolve(err(VAULT_ERROR.keyMissing));
  return runner.start({ agentId, input, link: linkOf(deps, agentId) }, signal);
}
