import { AUDIT_EVENT_TYPE } from '@taube-bot/audit/contracts';
import { err, ok, VaultEntryId, type AgentId, type Result } from '@taube-bot/shared/contracts';
import {
  VAULT_ENTRY_STATE,
  VAULT_ERROR,
  type OpenFields,
  type OutputMode,
  type VaultEntry,
  type VaultEntryType,
} from '@taube-bot/vault/contracts';
import type { VaultEntryChanges, VaultEntryRow } from '@taube-bot/vault/server-data';
import { randomUUID } from 'node:crypto';
import {
  assignmentEvent,
  changedEvent,
  createdEvent,
  fieldChanges,
  recorded,
  rulesChangedEvent,
  type VaultActor,
} from '../audit-events';
import { entryView } from '../entry-view';
import { rulesDiffer } from '../rules';
import type { VaultDependencies } from '../vault-dependencies';

export interface NewEntry {
  readonly name: string;
  readonly description: string;
  readonly type: VaultEntryType;
  readonly host: string | null;
  readonly programs: string[];
  readonly openFields: OpenFields;
  readonly secretFields: readonly string[];
  readonly outputMode: OutputMode;
}

/** The entry or, when it is gone, `not-found`. */
export function viewOf(
  deps: VaultDependencies,
  id: VaultEntryId,
): Result<VaultEntry, typeof VAULT_ERROR.notFound> {
  const view = entryView(deps, id);
  return view === undefined ? err(VAULT_ERROR.notFound) : ok(view);
}

function nameTaken({ repository }: VaultDependencies, name: string, id?: VaultEntryId): boolean {
  const holder = repository.findEntryByName(name);
  return holder !== undefined && holder.id !== id;
}

/**
 * Stores a new entry in state `requested`, with its "created" event. An agent that creates
 * an entry gets it assigned at once (spec §5.1 rule 2), with an "assigned" event.
 */
export function insertEntry(
  deps: VaultDependencies,
  by: VaultActor,
  entry: NewEntry,
  assignTo: AgentId | null,
): Result<VaultEntry, typeof VAULT_ERROR.nameTaken | typeof VAULT_ERROR.notFound> {
  if (nameTaken(deps, entry.name)) return err(VAULT_ERROR.nameTaken);
  const { secretFields, ...fields } = entry;
  const now = deps.clock.now().toISOString();
  const row: VaultEntryRow = {
    ...fields,
    id: VaultEntryId.parse(randomUUID()),
    state: VAULT_ENTRY_STATE.requested,
    createdBy: by.actor,
    orphaned: false,
    createdAt: now,
    updatedAt: now,
  };
  deps.repository.atomically(() => {
    deps.repository.insertEntry(row, secretFields);
    recorded(deps.audit.append(createdEvent(by, row, secretFields)));
    if (assignTo === null) return;
    deps.repository.assign(row.id, assignTo, now);
    recorded(deps.audit.append(assignmentEvent(AUDIT_EVENT_TYPE.assigned, by, row, assignTo)));
  });
  return viewOf(deps, row.id);
}

function secretFieldNames({ repository }: VaultDependencies, id: VaultEntryId): string[] {
  return repository.secretFields([id]).map(({ name }) => name);
}

/** Whether `openFields` would reuse the name of one of the entry's secret fields. */
export function clashesWithSecretField(
  deps: VaultDependencies,
  id: VaultEntryId,
  openFields: OpenFields | undefined,
): boolean {
  return (
    openFields !== undefined &&
    secretFieldNames(deps, id).some((name) => Object.hasOwn(openFields, name))
  );
}

/**
 * Writes changes to an entry with one "rules-changed" event for host, type and programs
 * and one "changed" event for the other fields, each only if something changed (spec §6).
 */
export function updateEntry(
  deps: VaultDependencies,
  by: VaultActor,
  row: VaultEntryRow,
  changes: VaultEntryChanges,
): Result<VaultEntry, typeof VAULT_ERROR.notFound | typeof VAULT_ERROR.nameTaken> {
  if (changes.name !== undefined && nameTaken(deps, changes.name, row.id)) {
    return err(VAULT_ERROR.nameTaken);
  }
  const after: VaultEntryRow = { ...row, ...changes };
  const changed = fieldChanges(row, after);
  if (!rulesDiffer(row, after) && changed.length === 0) return viewOf(deps, row.id);
  deps.repository.atomically(() => {
    deps.repository.updateEntry(row.id, { ...changes, updatedAt: deps.clock.now().toISOString() });
    if (rulesDiffer(row, after)) recorded(deps.audit.append(rulesChangedEvent(by, row, after)));
    if (changed.length === 0) return;
    const event = changedEvent(by, row, changed);
    recorded(deps.audit.appendEntryChange(event, secretFieldNames(deps, row.id)));
  });
  return viewOf(deps, row.id);
}
