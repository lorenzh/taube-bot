# @taube-bot/vault/server-data

## Purpose

Drizzle tables and repository of the vault (spec §5.2, §5.4). It stores sealed values only: AES-256-GCM output with the ID of the key that sealed it, never a plain value.

## Public API

- `vaultEntries`, `vaultSecretFields`, `vaultAssignments`: tables `vault_entries`, `vault_secret_fields` (one row per secret field, `sealed` and `key_id` empty until set) and `vault_assignments`; deleting an entry deletes its fields and assignments.
- `createVaultRepository(db)`, `VaultRepository`: reads and writes; `atomically(work)` runs a change and its audit events in one transaction.
- `VaultEntryRow`, `VaultSecretFieldRow`, `VaultEntryChanges`, `SealedValue`: row types.

## Tests

No specs of its own: the repository runs in the specs of `vault-server-domain` on a migrated in-memory database (`bun nx test vault-server-domain`).
