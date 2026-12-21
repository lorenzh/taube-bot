import { err, ok, type Result, type VaultEntryId } from '@taube-bot/shared/contracts';
import {
  VAULT_ENTRY_STATE,
  VAULT_ERROR,
  type UserCreateEntryInput,
  type UserUpdateEntryInput,
  type VaultEntry,
  type VaultErrorCode,
} from '@taube-bot/vault/contracts';
import { deletedEvent, recorded, rejectedEvent, USER } from '../audit-events';
import { addedInterpreters } from '../rules';
import type { VaultDependencies } from '../vault-dependencies';
import { definedOnly } from './defined-only';
import { clashesWithSecretField, insertEntry, updateEntry, viewOf } from './write-entry';

/** The user creates an entry in the app; it stays `requested` until its values are set. */
export function createByUser(
  deps: VaultDependencies,
  input: UserCreateEntryInput,
): Result<VaultEntry, VaultErrorCode> {
  const { confirmInterpreters, ...entry } = input;
  if (confirmInterpreters !== true && addedInterpreters([], entry.programs).length > 0) {
    return err(VAULT_ERROR.interpreterNeedsConfirmation);
  }
  return insertEntry(deps, USER, entry, null);
}

/** The user changes any field but the secret ones, also after a value was set (E17). */
export function updateByUser(
  deps: VaultDependencies,
  id: VaultEntryId,
  input: UserUpdateEntryInput,
): Result<VaultEntry, VaultErrorCode> {
  const row = deps.repository.findEntry(id);
  if (row === undefined) return err(VAULT_ERROR.notFound);
  const { confirmInterpreters, ...changes } = input;
  const programs = changes.programs ?? row.programs;
  if (confirmInterpreters !== true && addedInterpreters(row.programs, programs).length > 0) {
    return err(VAULT_ERROR.interpreterNeedsConfirmation);
  }
  if (clashesWithSecretField(deps, id, changes.openFields)) {
    return err(VAULT_ERROR.fieldNameTaken);
  }
  return updateEntry(deps, USER, row, definedOnly(changes));
}

/** Only a requested entry can be turned down; the agent then sees `rejected` (spec §5.2). */
export function rejectRequest(
  deps: VaultDependencies,
  id: VaultEntryId,
): Result<VaultEntry, VaultErrorCode> {
  const row = deps.repository.findEntry(id);
  if (row === undefined) return err(VAULT_ERROR.notFound);
  if (row.state !== VAULT_ENTRY_STATE.requested) return err(VAULT_ERROR.notRequested);
  deps.repository.atomically(() => {
    const updatedAt = deps.clock.now().toISOString();
    deps.repository.updateEntry(id, { state: VAULT_ENTRY_STATE.rejected, updatedAt });
    recorded(deps.audit.append(rejectedEvent(row)));
  });
  return viewOf(deps, id);
}

/** Deletes the entry with its sealed values and assignments; the audit keeps its history. */
export function deleteEntry(
  deps: VaultDependencies,
  id: VaultEntryId,
): Result<void, typeof VAULT_ERROR.notFound> {
  const row = deps.repository.findEntry(id);
  if (row === undefined) return err(VAULT_ERROR.notFound);
  deps.repository.atomically(() => {
    deps.repository.deleteEntry(id);
    recorded(deps.audit.append(deletedEvent(row)));
  });
  return ok(undefined);
}
