import { err, type Result, type VaultEntryId } from '@taube-bot/shared/contracts';
import {
  VAULT_ENTRY_STATE,
  VAULT_ERROR,
  type SetValuesInput,
  type VaultEntry,
} from '@taube-bot/vault/contracts';
import type { VaultSecretFieldRow } from '@taube-bot/vault/server-data';
import { recorded, valueSetEvent } from '../audit-events';
import { fieldStatus } from '../entry-view';
import { rulesHashOf } from '../rules';
import type { VaultDependencies } from '../vault-dependencies';
import { viewOf } from './write-entry';

type SetValuesError =
  typeof VAULT_ERROR.notFound | typeof VAULT_ERROR.fieldNotFound | typeof VAULT_ERROR.rulesChanged;

function allSet(fields: readonly VaultSecretFieldRow[], keyId: string): boolean {
  return fields.every((field) => fieldStatus(field, keyId).isSet);
}

/**
 * The user sets or replaces secret values in the app (spec §5.1 rules 3 and 4); no agent
 * reaches this. The app sends the `rulesHash` it showed; if description, type, host,
 * programs or open fields changed since, nothing is sealed (`rules-changed`). Each value is
 * sealed for its entry and field before it is stored, and the audit learns only which field was set and whether it replaced a value. Once every secret
 * field holds a value under the current key, the entry is `set`; setting again always works,
 * also after a rejection or a lost key.
 */
export function setValues(
  deps: VaultDependencies,
  id: VaultEntryId,
  { rulesHash, values }: SetValuesInput,
): Result<VaultEntry, SetValuesError> {
  const { repository, cipher, clock } = deps;
  const row = repository.findEntry(id);
  if (row === undefined) return err(VAULT_ERROR.notFound);
  if (rulesHash !== rulesHashOf(row)) return err(VAULT_ERROR.rulesChanged);
  const fields = new Map(repository.secretFields([id]).map((field) => [field.name, field]));
  if (Object.keys(values).some((name) => !fields.has(name))) {
    return err(VAULT_ERROR.fieldNotFound);
  }
  repository.atomically(() => {
    const setAt = clock.now().toISOString();
    for (const [field, value] of Object.entries(values)) {
      const sealed = cipher.seal(value, { entryId: id, field });
      repository.storeValue(id, field, { sealed, keyId: cipher.keyId, setAt });
      const replaced = fields.get(field)?.sealed !== null;
      recorded(deps.audit.append(valueSetEvent(row, field, replaced)));
    }
    if (allSet(repository.secretFields([id]), cipher.keyId)) {
      repository.updateEntry(id, { state: VAULT_ENTRY_STATE.set, updatedAt: setAt });
    }
  });
  return viewOf(deps, id);
}
