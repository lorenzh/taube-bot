import { AuditActor } from '@taube-bot/audit/contracts';
import type { AgentId, VaultEntryId } from '@taube-bot/shared/contracts';
import type { AgentVaultEntry, SecretFieldStatus, VaultEntry } from '@taube-bot/vault/contracts';
import type { VaultEntryRow, VaultSecretFieldRow } from '@taube-bot/vault/server-data';
import { rulesHashOf } from './rules';
import type { VaultDependencies } from './vault-dependencies';

type ViewDependencies = Pick<VaultDependencies, 'repository' | 'cipher'>;

/**
 * Whether a field holds a value under the current key. A value sealed with another key is
 * lost (spec §5.4): it counts as unset, and the field is marked `keyLost`.
 */
export function fieldStatus(field: VaultSecretFieldRow, keyId: string): SecretFieldStatus {
  const sealed = field.sealed !== null;
  const usable = sealed && field.keyId === keyId;
  return {
    name: field.name,
    isSet: usable,
    setAt: usable ? field.setAt : null,
    keyLost: sealed && !usable,
  };
}

function groupBy<Item>(items: readonly Item[], key: (item: Item) => string): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return groups;
}

function toView(
  row: VaultEntryRow,
  fields: readonly SecretFieldStatus[],
  assignedTo: readonly AgentId[],
): VaultEntry {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    type: row.type,
    host: row.host,
    programs: row.programs,
    openFields: row.openFields,
    secretFields: [...fields],
    state: row.state,
    outputMode: row.outputMode,
    createdBy: AuditActor.parse(row.createdBy),
    orphaned: row.orphaned,
    keyLost: fields.some(({ keyLost }) => keyLost),
    rulesHash: rulesHashOf(row),
    assignedTo: [...assignedTo],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Entries as the app shows them, with field status and assignments; never a value. */
export function entryViews(
  { repository, cipher }: ViewDependencies,
  ids?: readonly VaultEntryId[],
): VaultEntry[] {
  const rows = repository.listEntries(ids);
  const rowIds = rows.map(({ id }) => id);
  const fields = groupBy(repository.secretFields(rowIds), ({ entryId }) => entryId);
  const agents = groupBy(repository.assignments(rowIds), ({ entryId }) => entryId);
  return rows.map((row) =>
    toView(
      row,
      (fields.get(row.id) ?? []).map((field) => fieldStatus(field, cipher.keyId)),
      (agents.get(row.id) ?? []).map(({ agentId }) => agentId),
    ),
  );
}

export function entryView(deps: ViewDependencies, id: VaultEntryId): VaultEntry | undefined {
  return entryViews(deps, [id])[0];
}

/** What an assigned agent sees of an entry (spec §4.2): no creator, no other agents. */
export function agentView(entry: VaultEntry): AgentVaultEntry {
  const { id, name, description, type, host, programs, openFields } = entry;
  const { secretFields, state, outputMode, keyLost } = entry;
  return {
    id,
    name,
    description,
    type,
    host,
    programs,
    openFields,
    secretFields,
    state,
    outputMode,
    keyLost,
  };
}
