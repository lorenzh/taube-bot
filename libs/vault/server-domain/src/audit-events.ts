import { AUDIT_EVENT_TYPE, USER_ACTOR, type AuditActor } from '@taube-bot/audit/contracts';
import type { AppendableEventInput, AuditLog } from '@taube-bot/audit/server-domain';
import type { AgentId, Result, TaubeSessionId } from '@taube-bot/shared/contracts';
import type { VaultEntryRow } from '@taube-bot/vault/server-data';
import { rulesOf } from './rules';

/** Who changes the vault: the user in the app, or an agent through `ta` in a Taube session. */
export interface VaultActor {
  readonly actor: AuditActor;
  readonly taubeSessionId: TaubeSessionId | null;
}

export const USER: VaultActor = { actor: USER_ACTOR, taubeSessionId: null };

type FieldChange = { field: string; before: string | null; after: string | null };
type EventOf<Type extends AppendableEventInput['type']> = Extract<
  AppendableEventInput,
  { type: Type }
>;

/**
 * The vault writes inside a transaction; a refused event throws, which rolls the change
 * back. The vault's caps stay within the audit's, so this signals a bug, not bad input.
 */
export function recorded(result: Result<unknown, string>): void {
  if (!result.ok) throw new Error(`audit refused a vault event: ${result.code}`);
}

function common(by: VaultActor, row: VaultEntryRow, agentId: AgentId | null) {
  const { actor, taubeSessionId } = by;
  return { actor, agentId, vaultEntryId: row.id, taubeSessionId, link: null };
}

/** The agent an event concerns when an agent acts; `null` for the user. */
function actingAgent({ actor }: VaultActor): AgentId | null {
  return actor === USER_ACTOR ? null : actor;
}

export function createdEvent(
  by: VaultActor,
  row: VaultEntryRow,
  secretFields: readonly string[],
): EventOf<'created'> {
  const { name, description, openFields } = row;
  return {
    ...common(by, row, actingAgent(by)),
    type: AUDIT_EVENT_TYPE.created,
    payload: {
      name,
      description,
      openFields,
      secretFields: [...secretFields],
      rules: rulesOf(row),
    },
  };
}

type AssignmentType = typeof AUDIT_EVENT_TYPE.assigned | typeof AUDIT_EVENT_TYPE.revoked;

export function assignmentEvent(
  type: AssignmentType,
  by: VaultActor,
  row: VaultEntryRow,
  agentId: AgentId,
): EventOf<AssignmentType> {
  return { ...common(by, row, agentId), type, payload: {} };
}

export function rulesChangedEvent(
  by: VaultActor,
  before: VaultEntryRow,
  after: VaultEntryRow,
): EventOf<'rules-changed'> {
  return {
    ...common(by, before, actingAgent(by)),
    type: AUDIT_EVENT_TYPE.rulesChanged,
    payload: { before: rulesOf(before), after: rulesOf(after) },
  };
}

function openFieldChanges(before: VaultEntryRow, after: VaultEntryRow): FieldChange[] {
  const names = [...new Set([...Object.keys(before.openFields), ...Object.keys(after.openFields)])];
  return names
    .map((field) => ({
      field,
      before: before.openFields[field] ?? null,
      after: after.openFields[field] ?? null,
    }))
    .filter((change) => change.before !== change.after);
}

/** Changes of name, description, output mode and open fields; never of a secret field. */
export function fieldChanges(before: VaultEntryRow, after: VaultEntryRow): FieldChange[] {
  const attributes: FieldChange[] = [
    { field: 'name', before: before.name, after: after.name },
    { field: 'description', before: before.description, after: after.description },
    { field: 'output-mode', before: before.outputMode, after: after.outputMode },
  ];
  return [
    ...attributes.filter((change) => change.before !== change.after),
    ...openFieldChanges(before, after),
  ];
}

export function changedEvent(
  by: VaultActor,
  row: VaultEntryRow,
  changes: FieldChange[],
): Parameters<AuditLog['appendEntryChange']>[0] {
  return {
    ...common(by, row, actingAgent(by)),
    type: AUDIT_EVENT_TYPE.changed,
    payload: { changes },
  };
}

export function valueSetEvent(row: VaultEntryRow, field: string, replaced: boolean) {
  return {
    ...common(USER, row, null),
    type: AUDIT_EVENT_TYPE.valueSet,
    payload: { field, replaced },
  } satisfies EventOf<'value-set'>;
}

export function rejectedEvent(row: VaultEntryRow): EventOf<'request-rejected'> {
  return { ...common(USER, row, null), type: AUDIT_EVENT_TYPE.requestRejected, payload: {} };
}

export function deletedEvent(row: VaultEntryRow): EventOf<'deleted'> {
  return {
    ...common(USER, row, null),
    type: AUDIT_EVENT_TYPE.deleted,
    payload: { name: row.name },
  };
}

/** What an agent asked for and why the vault refused it. */
export interface Refusal {
  readonly command: 'get' | 'create' | 'update';
  /** The entry name the agent gave. */
  readonly name: string;
  /** The entry the name belongs to, if any. */
  readonly entryId: VaultEntryRow['id'] | null;
  readonly reason: string;
}

export function refusedEvent(by: VaultActor, refusal: Refusal): EventOf<'refused'> {
  const { command, name, entryId, reason } = refusal;
  return {
    actor: by.actor,
    agentId: actingAgent(by),
    vaultEntryId: entryId,
    taubeSessionId: by.taubeSessionId,
    link: null,
    type: AUDIT_EVENT_TYPE.refused,
    payload: { command, name, reason },
  };
}
