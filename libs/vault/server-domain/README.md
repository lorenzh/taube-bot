# @taube-bot/vault/server-domain

## Purpose

The vault as the server sees it (spec §5.1, §5.2, §5.4): entries and their assignment to agents, values sealed with AES-256-GCM per field, rules for type, host and programs, entry states, and key loss. Every creation, change, assignment and `ta vault list/get` goes to the audit; no value ever does.

## Public API

- `openVault(options)` returns a `VaultService`: `user` (app: list, get, create, update, `setValues`, reject, assign, revoke, delete), `agent` (`ta vault list/get/create/update`, each with the agent's `TurnKey`), `release` and `onAgentDeleted`.
- `setValues` needs the entry's `rulesHash` as the app showed it; after a change of description, type, host, programs or open fields it answers `vault.rules-changed`. The agent cannot change those once any value is sealed.
- Agent requests: a refused `get` of an existing unassigned entry and every refused `create` or `update` go to the turn's "refused" event, identical ones counted, written when the turn ends; a call of an agent that no longer exists is `vault.agent-not-found`. Entry names are unique across all agents (spec §5.2), so `name-taken` tells an agent that a name exists.
- `release(agentId, refs)`: for `vault run` (T72) only; decrypts the named values of entries assigned to the agent and `set`, with their programs and output mode, as `ReleasedValue`s. Codes: `not-found`, `field-not-found`, `value-missing`, `key-lost`, `decrypt-failed`. Contract: call it immediately before the launcher's `exec`, with nothing awaited in between, so the assignment and state are checked at that moment; drop the values after `exec`.
- `openVaultCleanup({ db, audit, queries })`: only `onAgentDeleted`, which needs no key; the server registers it while `vault.key` is missing.
- `onAgentDeleted` first flushes the agent's open `ta vault` turns from the query bundler, then withdraws its assignments.
- `loadVaultKey(secretsDir)`, `VAULT_KEY_FILE`: reads `vault.key` (64 hex digits) once at start; `vault.key-missing` otherwise.
- `createVaultCipher(keyBytes)`, `VaultCipher`, `SealBinding`: seal and open a value bound to entry ID and field name (AAD); `keyId` names the key.
- `ReleasedValue`: a decrypted value; only `reveal()` shows it, strings, JSON and inspection show `[vault value]`.
- Key loss (§5.4): values sealed under another key count as unset and mark their field and entry `keyLost`; the user sets them again.
- Entry point `@taube-bot/vault/server-domain/testing`: `createTestVault()`, `turnOf()`, `githubEntry()`, `setValuesAsApp()`, `databaseContains()`, `CANARY`.

## Tests

`bun nx test vault-server-domain`: crypto with tamper cases (wrong AAD, swapped fields, wrong key, truncated or flipped ciphertext), key loading, user and agent commands with their audit events, assignments, limits, release and key loss.
