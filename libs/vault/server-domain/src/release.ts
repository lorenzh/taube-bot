import { err, ok, type AgentId, type Result, type VaultEntryId } from '@taube-bot/shared/contracts';
import { VAULT_ENTRY_STATE, VAULT_ERROR, type OutputMode } from '@taube-bot/vault/contracts';
import type { VaultEntryRow } from '@taube-bot/vault/server-data';
import { assignedEntry } from './commands/agent-commands';
import { ReleasedValue } from './crypto/released-value';
import type { VaultDependencies } from './vault-dependencies';

/** `entry.field` as `vault run --env VAR=entry.field` or `--stdin entry.field` names it. */
export interface SecretRef {
  readonly entry: string;
  readonly field: string;
}

/** A decrypted value with what `vault run` checks and needs next. */
export interface ReleasedSecret<Ref extends SecretRef = SecretRef> {
  /** The reference as the caller passed it, so it may carry where the value goes. */
  readonly ref: Ref;
  readonly entryId: VaultEntryId;
  /** The entry's program list; `vault run` compares the base name of argv[0] with it. */
  readonly programs: readonly string[];
  /** The entry's host; `vault run` refuses a URL argument for another host. */
  readonly host: string | null;
  readonly outputMode: OutputMode;
  readonly value: ReleasedValue;
}

export type ReleaseError =
  | typeof VAULT_ERROR.notFound
  | typeof VAULT_ERROR.fieldNotFound
  | typeof VAULT_ERROR.valueMissing
  | typeof VAULT_ERROR.keyLost
  | typeof VAULT_ERROR.decryptFailed;

function openField(
  { repository, cipher }: VaultDependencies,
  row: VaultEntryRow,
  field: string,
): Result<ReleasedValue, ReleaseError> {
  const stored = repository.secretFields([row.id]).find(({ name }) => name === field);
  if (stored === undefined) return err(VAULT_ERROR.fieldNotFound);
  if (stored.sealed === null) return err(VAULT_ERROR.valueMissing);
  if (stored.keyId !== cipher.keyId) return err(VAULT_ERROR.keyLost);
  const plain = cipher.open(stored.sealed, { entryId: row.id, field });
  return plain.ok ? ok(new ReleasedValue(plain.value)) : plain;
}

function releaseOne<Ref extends SecretRef>(
  deps: VaultDependencies,
  agentId: AgentId,
  ref: Ref,
): Result<ReleasedSecret<Ref>, ReleaseError> {
  const row = assignedEntry(deps, agentId, ref.entry);
  if (row === undefined) return err(VAULT_ERROR.notFound);
  if (row.state !== VAULT_ENTRY_STATE.set) return err(VAULT_ERROR.valueMissing);
  const value = openField(deps, row, ref.field);
  if (!value.ok) return value;
  const { id: entryId, programs, host, outputMode } = row;
  return ok({ ref, entryId, programs, host, outputMode, value: value.value });
}

/**
 * Decrypts the values a `vault run` of the agent names (spec §5.3 step 2, first half): each
 * entry must be assigned to the agent and `set`, and each value must open under the current
 * key. The first failing reference fails the whole call. Program list, blocklist, host, audit
 * and the launcher's `exec` belong to `vault run` (`./run`); the values must go nowhere but into the
 * started process's environment or stdin (spec §5.1 rule 5).
 *
 * Contract for the caller: call `release` immediately before the launcher's `exec`, after
 * every other check and with nothing awaited in between, and drop the values right after.
 * A value released earlier can outlive a revoke, a rejection or a new value. The assignment
 * is checked here, at release time, so a revoke takes effect for the next run.
 */
export function releaseSecrets<Ref extends SecretRef>(
  deps: VaultDependencies,
  agentId: AgentId,
  refs: readonly Ref[],
): Result<ReleasedSecret<Ref>[], ReleaseError> {
  const released: ReleasedSecret<Ref>[] = [];
  for (const ref of refs) {
    const secret = releaseOne(deps, agentId, ref);
    if (!secret.ok) return secret;
    released.push(secret.value);
  }
  return ok(released);
}
