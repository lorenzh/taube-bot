# @taube-bot/vault/contracts

## Purpose

Schemas, limits and error codes of the vault (spec §5.1, §5.2): entries without values, the requests of agents (`ta vault create/update`) and of the app, and the rules for type, host and programs.

## Public API

- `VaultEntry`, `AgentVaultEntry`, `SecretFieldStatus`: an entry as the app and as an assigned agent see it; a secret field only says whether it is set or its key was lost, never the value.
- `AgentCreateEntryInput`, `AgentUpdateEntryInput`: agent requests; they name secret fields but carry no value.
- `UserCreateEntryInput`, `UserUpdateEntryInput`, `SetValuesInput`: app requests; only `SetValuesInput` carries values, together with the `rulesHash` the app showed. Values must be well-formed Unicode.
- `EntryName`, `FieldName`, `Host`, `ProgramName`, `Programs`, `OpenFields`, `SecretValue`, `VaultRules`, `RulesHash`, `VaultEntryType`, `VaultEntryState`, `OutputMode`: field schemas.
- `INTERPRETERS`, `isInterpreter`, `interpretersIn`: shells and interpreters that only the user may allow (also with a version suffix, such as `python3`).
- `VAULT_LIMITS`, `VAULT_ENTRY_STATE(S)`, `VAULT_ENTRY_TYPES`, `OUTPUT_MODE(S)`, `RESERVED_FIELD_NAMES`: constants; every limit that reaches the audit stays within `AUDIT_LIMITS`.
- `VAULT_ERROR`, `VaultErrorCode`: error catalog.

## Tests

`bun nx test vault-contracts`: `inputs.spec.ts` covers the schema boundaries and that the limits fit the audit.
