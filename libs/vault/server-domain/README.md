# @taube-bot/vault/server-domain

## Purpose

The vault as the server sees it (spec §5.1, §5.2, §5.4): entries and their assignment to agents, values sealed with AES-256-GCM per field, rules for type, host and programs, entry states, and key loss. Every creation, change, assignment and `ta vault list/get` goes to the audit; no value ever does.

## Public API

- `openVault(options)` returns a `VaultService`: `user` (app: list, get, create, update, `setValues`, reject, assign, revoke, delete), `agent` (`ta vault list/get/create/update`, each with the agent's `TurnKey`), `release` and `onAgentDeleted`.
- `release(agentId, refs)`: for `vault run` (T72) only; decrypts the named values of entries assigned to the agent and `set`, with their programs and output mode, as `ReleasedValue`s. Codes: `not-found`, `field-not-found`, `value-missing`, `key-lost`, `decrypt-failed`.
- `openVaultCleanup({ db, audit })`: only `onAgentDeleted`, which needs no key; the server registers it while `vault.key` is missing.
- `loadVaultKey(secretsDir)`, `VAULT_KEY_FILE`: reads `vault.key` (64 hex digits) once at start; `vault.key-missing` otherwise.
- `createVaultCipher(keyBytes)`, `VaultCipher`, `SealBinding`: seal and open a value bound to entry ID and field name (AAD); `keyId` names the key.
- `ReleasedValue`: a decrypted value; only `reveal()` shows it, strings, JSON and inspection show `[vault value]`.
- Key loss (§5.4): values sealed under another key count as unset and mark their field and entry `keyLost`; the user sets them again.
- Entry point `@taube-bot/vault/server-domain/testing`: `createTestVault()`, `turnOf()`, `githubEntry()`, `databaseContains()`, `CANARY`.

## Tests

`bun nx test vault-server-domain`: crypto with tamper cases (wrong AAD, swapped fields, wrong key, truncated or flipped ciphertext), key loading, user and agent commands with their audit events, assignments, limits, release and key loss.
