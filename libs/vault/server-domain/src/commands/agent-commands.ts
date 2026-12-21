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
import { agentView, entryViews } from '../entry-view';
import { addedInterpreters, agentMayChangeRules, changesProposedFields } from '../rules';
import type { VaultDependencies } from '../vault-dependencies';
import { actorOf, entryForAgent, refuse } from './agent-access';
import { hasRoomForEntry } from './assignments';
import { definedOnly } from './defined-only';
import { clashesWithSecretField, insertEntry, updateEntry, viewOf } from './write-entry';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * An entry by name, but only if it is assigned to the agent (spec §5.1 rule 1). Leaves no
 * audit trace; `vault run` (T72) records its own rejections.
 */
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

/** Why `ta vault create` is refused, if it is. Names are unique across all agents (§5.2). */
function createRefusal(
  deps: VaultDependencies,
  agentId: AgentId,
  input: AgentCreateEntryInput,
): VaultErrorCode | undefined {
  if (addedInterpreters([], input.programs).length > 0) return VAULT_ERROR.interpreterNotAllowed;
  if (!hasRoomForEntry(deps, agentId)) return VAULT_ERROR.entryLimit;
  if (!withinDailyLimit(deps, agentId)) return VAULT_ERROR.dailyLimit;
  if (deps.repository.findEntryByName(input.name) !== undefined) return VAULT_ERROR.nameTaken;
  return undefined;
}

/**
 * `ta vault create` (spec §5.2): the entry starts `requested` and is assigned to the agent.
 * The agent names its secret fields but never fills them, and cannot list a shell or
 * interpreter. At most 50 entries per agent and 10 new ones within 24 hours. A refused
 * request leaves a "refused" event. An agent that no longer exists (deleted while the call
 * came in) gets nothing, so no assignment outlives it.
 */
export function createByAgent(
  deps: VaultDependencies,
  turn: TurnKey,
  input: AgentCreateEntryInput,
): Result<AgentVaultEntry, VaultErrorCode> {
  if (!deps.agentExists(turn.agentId)) return err(VAULT_ERROR.agentNotFound);
  const reason = createRefusal(deps, turn.agentId, input);
  if (reason !== undefined) {
    const entryId = deps.repository.findEntryByName(input.name)?.id ?? null;
    return refuse(deps, turn, { command: 'create', name: input.name, entryId, reason });
  }
  const entry = { ...input, outputMode: OUTPUT_MODE.masked };
  const created = insertEntry(deps, actorOf(turn), entry, turn.agentId);
  return created.ok ? ok(agentView(created.value)) : created;
}

/** Why `ta vault update` of an assigned entry is refused, if it is. */
function updateRefusal(
  deps: VaultDependencies,
  row: VaultEntryRow,
  input: AgentUpdateEntryInput,
): VaultErrorCode | undefined {
  const fields = deps.repository.secretFields([row.id]);
  if (changesProposedFields(input) && !agentMayChangeRules(row, fields)) {
    return VAULT_ERROR.rulesLocked;
  }
  if (addedInterpreters(row.programs, input.programs ?? row.programs).length > 0) {
    return VAULT_ERROR.interpreterNotAllowed;
  }
  if (clashesWithSecretField(deps, row.id, input.openFields)) return VAULT_ERROR.fieldNameTaken;
  return undefined;
}

/**
 * `ta vault update` (spec §5.2, E17): the description always; host, type, programs and open
 * fields only while no value is sealed. A shell or interpreter the user added may stay.
 */
export function updateByAgent(
  deps: VaultDependencies,
  turn: TurnKey,
  name: string,
  input: AgentUpdateEntryInput,
): Result<AgentVaultEntry, VaultErrorCode> {
  if (!deps.agentExists(turn.agentId)) return err(VAULT_ERROR.agentNotFound);
  const row = entryForAgent(deps, turn, 'update', name);
  if (!row.ok) return row;
  const reason = updateRefusal(deps, row.value, input);
  if (reason !== undefined) {
    return refuse(deps, turn, { command: 'update', name, entryId: row.value.id, reason });
  }
  const updated = updateEntry(deps, actorOf(turn), row.value, definedOnly(input));
  return updated.ok ? ok(agentView(updated.value)) : updated;
}

/** `ta vault list`: the agent's entries without values; audited per turn (spec §6). */
export function listForAgent(deps: VaultDependencies, turn: TurnKey): AgentVaultEntry[] {
  if (!deps.agentExists(turn.agentId)) return [];
  deps.queries.record(turn, { command: 'list' });
  return entryViews(deps, deps.repository.assignedEntryIds(turn.agentId)).map(agentView);
}

/** `ta vault get`: one assigned entry with its state, never a value (spec §5.2). */
export function getForAgent(
  deps: VaultDependencies,
  turn: TurnKey,
  name: string,
): Result<AgentVaultEntry, typeof VAULT_ERROR.notFound | typeof VAULT_ERROR.agentNotFound> {
  if (!deps.agentExists(turn.agentId)) return err(VAULT_ERROR.agentNotFound);
  const row = entryForAgent(deps, turn, 'get', name);
  if (!row.ok) return row;
  deps.queries.record(turn, { command: 'get', entryId: row.value.id });
  const view = viewOf(deps, row.value.id);
  return view.ok ? ok(agentView(view.value)) : view;
}
