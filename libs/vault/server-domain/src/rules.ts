import {
  isInterpreter,
  VAULT_ENTRY_STATE,
  type OpenFields,
  type VaultRules,
} from '@taube-bot/vault/contracts';
import type { VaultEntryRow, VaultSecretFieldRow } from '@taube-bot/vault/server-data';
import { createHash } from 'node:crypto';

/** Host, type and programs of an entry (spec §5.2). */
export function rulesOf({ type, host, programs }: VaultEntryRow): VaultRules {
  return { type, host, programs };
}

const sameList = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length && left.every((item, index) => item === right[index]);

export function rulesDiffer(before: VaultEntryRow, after: VaultEntryRow): boolean {
  return (
    before.type !== after.type ||
    before.host !== after.host ||
    !sameList(before.programs, after.programs)
  );
}

/**
 * Host, type, programs and open fields: what an agent proposes and may change until a value
 * is set; after that only the user changes them (spec §5.2, E17).
 */
export interface ProposedFields {
  readonly type?: VaultRules['type'] | undefined;
  readonly host?: string | null | undefined;
  readonly programs?: readonly string[] | undefined;
  readonly openFields?: OpenFields | undefined;
}

export function changesProposedFields(input: ProposedFields): boolean {
  return (
    input.type !== undefined ||
    input.host !== undefined ||
    input.programs !== undefined ||
    input.openFields !== undefined
  );
}

/**
 * Whether the agent may still change the proposed fields: not once the entry is `set`, and
 * not once any value is sealed, so a value is never used under rules the user did not see.
 */
export function agentMayChangeRules(
  row: VaultEntryRow,
  secretFields: readonly Pick<VaultSecretFieldRow, 'sealed'>[],
): boolean {
  return row.state !== VAULT_ENTRY_STATE.set && secretFields.every(({ sealed }) => sealed === null);
}

/**
 * SHA-256 of description, type, host, programs and open fields (keys sorted): everything the
 * card shows the user before they fill values. The app sends it back when it sets values; a
 * mismatch means the agent changed one of them after the user looked (spec §5.2).
 */
export function rulesHashOf(row: VaultEntryRow): string {
  const { description, type, host, programs, openFields } = row;
  const fields = Object.entries(openFields).sort(([left], [right]) => (left < right ? -1 : 1));
  const canonical = JSON.stringify([description, type, host, programs, fields]);
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/** Shells and interpreters in `after` that `before` did not have (spec §5.2). */
export function addedInterpreters(
  before: readonly string[],
  after: readonly string[],
): readonly string[] {
  return after.filter((program) => isInterpreter(program) && !before.includes(program));
}
