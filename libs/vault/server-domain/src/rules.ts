import {
  isInterpreter,
  VAULT_ENTRY_STATE,
  type OpenFields,
  type VaultRules,
} from '@taube-bot/vault/contracts';
import type { VaultEntryRow } from '@taube-bot/vault/server-data';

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

export function agentMayChangeRules(row: VaultEntryRow): boolean {
  return row.state !== VAULT_ENTRY_STATE.set;
}

/** Shells and interpreters in `after` that `before` did not have (spec §5.2). */
export function addedInterpreters(
  before: readonly string[],
  after: readonly string[],
): readonly string[] {
  return after.filter((program) => isInterpreter(program) && !before.includes(program));
}
