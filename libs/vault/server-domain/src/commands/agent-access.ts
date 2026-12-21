import type { VaultRefusal } from '@taube-bot/audit/contracts';
import type { TurnKey } from '@taube-bot/audit/server-domain';
import { err, ok, type Result } from '@taube-bot/shared/contracts';
import { VAULT_ERROR, type VaultErrorCode } from '@taube-bot/vault/contracts';
import type { VaultEntryRow } from '@taube-bot/vault/server-data';
import type { VaultActor } from '../audit-events';
import type { VaultDependencies } from '../vault-dependencies';

export const actorOf = ({ agentId, taubeSessionId }: TurnKey): VaultActor => ({
  actor: agentId,
  taubeSessionId,
});

/**
 * Notes a refused agent request for the turn's "refused" event (spec §6), which the audit
 * writes when the turn ends, and answers with its code.
 */
export function refuse<const Code extends VaultErrorCode>(
  deps: VaultDependencies,
  turn: TurnKey,
  refusal: VaultRefusal & { readonly reason: Code },
): Result<never, Code> {
  deps.queries.refuse(turn, refusal);
  return err(refusal.reason);
}

/**
 * The entry the agent names, if it is assigned to it (spec §5.1 rule 1). An existing entry
 * that is not assigned is refused like a missing one, but leaves a "refused" event; a name
 * that matches no entry leaves none.
 */
export function entryForAgent(
  deps: VaultDependencies,
  turn: TurnKey,
  command: VaultRefusal['command'],
  name: string,
): Result<VaultEntryRow, typeof VAULT_ERROR.notFound> {
  const row = deps.repository.findEntryByName(name);
  if (row === undefined) return err(VAULT_ERROR.notFound);
  if (deps.repository.assignedEntryIds(turn.agentId).includes(row.id)) return ok(row);
  return refuse(deps, turn, { command, name, entryId: row.id, reason: VAULT_ERROR.notFound });
}
