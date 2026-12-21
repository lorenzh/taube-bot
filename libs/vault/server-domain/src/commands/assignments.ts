import { AUDIT_EVENT_TYPE } from '@taube-bot/audit/contracts';
import { err, type AgentId, type Result, type VaultEntryId } from '@taube-bot/shared/contracts';
import { VAULT_ERROR, VAULT_LIMITS, type VaultEntry } from '@taube-bot/vault/contracts';
import { assignmentEvent, recorded, USER } from '../audit-events';
import type { VaultDependencies } from '../vault-dependencies';
import { viewOf } from './write-entry';

type AssignError =
  typeof VAULT_ERROR.notFound | typeof VAULT_ERROR.agentNotFound | typeof VAULT_ERROR.entryLimit;

/** Spec §5.2: at most 50 entries per agent, whoever assigns them. */
export function hasRoomForEntry({ repository }: VaultDependencies, agentId: AgentId): boolean {
  return repository.assignedEntryIds(agentId).length < VAULT_LIMITS.entriesPerAgent;
}

/** The user gives an entry to one more agent (spec §5.2); assigning it again changes nothing. */
export function assignEntry(
  deps: VaultDependencies,
  id: VaultEntryId,
  agentId: AgentId,
): Result<VaultEntry, AssignError> {
  const { repository } = deps;
  const row = repository.findEntry(id);
  if (row === undefined) return err(VAULT_ERROR.notFound);
  if (!deps.agentExists(agentId)) return err(VAULT_ERROR.agentNotFound);
  if (repository.assignedEntryIds(agentId).includes(id)) return viewOf(deps, id);
  if (!hasRoomForEntry(deps, agentId)) return err(VAULT_ERROR.entryLimit);
  repository.atomically(() => {
    repository.assign(id, agentId, deps.clock.now().toISOString());
    recorded(deps.audit.append(assignmentEvent(AUDIT_EVENT_TYPE.assigned, USER, row, agentId)));
  });
  return viewOf(deps, id);
}

/** The user takes an entry away from an agent; taking it again changes nothing. */
export function revokeEntry(
  deps: VaultDependencies,
  id: VaultEntryId,
  agentId: AgentId,
): Result<VaultEntry, typeof VAULT_ERROR.notFound> {
  const { repository } = deps;
  const row = repository.findEntry(id);
  if (row === undefined) return err(VAULT_ERROR.notFound);
  repository.atomically(() => {
    if (!repository.revoke(id, agentId)) return;
    recorded(deps.audit.append(assignmentEvent(AUDIT_EVENT_TYPE.revoked, USER, row, agentId)));
  });
  return viewOf(deps, id);
}

/**
 * Hook for the agents domain when an agent is deleted (spec §9.1): its assignments are
 * withdrawn, each with a "revoked" event, and the entries it created are marked orphaned
 * for the user to decide about. Running it again changes nothing.
 */
export function withdrawAgent(
  deps: Pick<VaultDependencies, 'repository' | 'audit'>,
  agentId: AgentId,
): void {
  const { repository } = deps;
  repository.atomically(() => {
    for (const row of repository.listEntries(repository.assignedEntryIds(agentId))) {
      repository.revoke(row.id, agentId);
      recorded(deps.audit.append(assignmentEvent(AUDIT_EVENT_TYPE.revoked, USER, row, agentId)));
    }
    repository.markOrphaned(agentId);
  });
}
