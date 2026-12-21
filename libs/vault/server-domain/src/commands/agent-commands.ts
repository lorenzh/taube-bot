import type { TurnKey } from '@taube-bot/audit/server-domain';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import {
  OUTPUT_MODE,
  VAULT_ERROR,
  VAULT_LIMITS,
  type AgentCreateEntryInput,
  type AgentUpdateEntryInput,
  type AgentVaultEntry,
  type VaultErrorCode,
} from '@taube-bot/vault/contracts';
import type { VaultEntryRow } from '@taube-bot/vault/server-data';
import type { VaultActor } from '../audit-events';
import { agentView, entryViews } from '../entry-view';
import { addedInterpreters, agentMayChangeRules, changesProposedFields } from '../rules';
import type { VaultDependencies } from '../vault-dependencies';
import { hasRoomForEntry } from './assignments';
import { definedOnly } from './defined-only';
import { clashesWithSecretField, insertEntry, updateEntry, viewOf } from './write-entry';

const DAY_MS = 24 * 60 * 60 * 1000;

const actorOf = ({ agentId, taubeSessionId }: TurnKey): VaultActor => ({
  actor: agentId,
  taubeSessionId,
});

/** An entry by name, but only if it is assigned to the agent (spec §5.1 rule 1). */
export function assignedEntry(
  { repository }: VaultDependencies,
  agentId: AgentId,
  name: string,
): VaultEntryRow | undefined {
  const row = repository.findEntryByName(name);
  return row !== undefined && repository.assignedEntryIds(agentId).includes(row.id)
    ? row
    : undefined;
}

function withinDailyLimit({ repository, clock }: VaultDependencies, agentId: AgentId): boolean {
  const since = new Date(clock.now().getTime() - DAY_MS).toISOString();
  return repository.countCreatedAfter(agentId, since) < VAULT_LIMITS.newEntriesPerAgentPerDay;
}

/**
 * `ta vault create` (spec §5.2): the entry starts `requested` and is assigned to the agent.
 * The agent names its secret fields but never fills them, and cannot list a shell or
 * interpreter. At most 50 entries per agent and 10 new ones within 24 hours.
 */
export function createByAgent(
  deps: VaultDependencies,
  turn: TurnKey,
  input: AgentCreateEntryInput,
): Result<AgentVaultEntry, VaultErrorCode> {
  if (addedInterpreters([], input.programs).length > 0) {
    return err(VAULT_ERROR.interpreterNotAllowed);
  }
  if (!hasRoomForEntry(deps, turn.agentId)) return err(VAULT_ERROR.entryLimit);
  if (!withinDailyLimit(deps, turn.agentId)) return err(VAULT_ERROR.dailyLimit);
  const entry = { ...input, outputMode: OUTPUT_MODE.masked };
  const created = insertEntry(deps, actorOf(turn), entry, turn.agentId);
  return created.ok ? ok(agentView(created.value)) : created;
}

/**
 * `ta vault update` (spec §5.2, E17): the description always; host, type, programs and open
 * fields only until a value is set. A shell or interpreter the user added may stay.
 */
export function updateByAgent(
  deps: VaultDependencies,
  turn: TurnKey,
  name: string,
  input: AgentUpdateEntryInput,
): Result<AgentVaultEntry, VaultErrorCode> {
  const row = assignedEntry(deps, turn.agentId, name);
  if (row === undefined) return err(VAULT_ERROR.notFound);
  if (changesProposedFields(input) && !agentMayChangeRules(row)) {
    return err(VAULT_ERROR.rulesLocked);
  }
  if (addedInterpreters(row.programs, input.programs ?? row.programs).length > 0) {
    return err(VAULT_ERROR.interpreterNotAllowed);
  }
  if (clashesWithSecretField(deps, row.id, input.openFields)) {
    return err(VAULT_ERROR.fieldNameTaken);
  }
  const updated = updateEntry(deps, actorOf(turn), row, definedOnly(input));
  return updated.ok ? ok(agentView(updated.value)) : updated;
}

/** `ta vault list`: the agent's entries without values; audited per turn (spec §6). */
export function listForAgent(deps: VaultDependencies, turn: TurnKey): AgentVaultEntry[] {
  deps.queries.record(turn, { command: 'list' });
  return entryViews(deps, deps.repository.assignedEntryIds(turn.agentId)).map(agentView);
}

/** `ta vault get`: one assigned entry with its state, never a value (spec §5.2). */
export function getForAgent(
  deps: VaultDependencies,
  turn: TurnKey,
  name: string,
): Result<AgentVaultEntry, typeof VAULT_ERROR.notFound> {
  const row = assignedEntry(deps, turn.agentId, name);
  if (row === undefined) return err(VAULT_ERROR.notFound);
  deps.queries.record(turn, { command: 'get', entryId: row.id });
  const view = viewOf(deps, row.id);
  return view.ok ? ok(agentView(view.value)) : view;
}
