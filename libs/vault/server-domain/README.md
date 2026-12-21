# @taube-bot/vault/server-domain

## Purpose

The vault as the server sees it (spec §5.1 to §5.4): entries and their assignment to agents, values sealed with AES-256-GCM per field, rules for type, host and programs, entry states, key loss, and `vault run`. Every creation, change, assignment and `ta vault list/get` goes to the audit; no value ever does.

## Public API

- `openVault(options)` returns a `VaultService`: `user` (app: list, get, create, update, `setValues`, reject, assign, revoke, delete), `agent` (`ta vault list/get/create/update`, each with the agent's `TurnKey`), `release` and `onAgentDeleted`.
- `setValues` needs the entry's `rulesHash` as the app showed it; after a change of description, type, host, programs or open fields it answers `vault.rules-changed`. The agent cannot change those once any value is sealed.
- Agent requests: a refused `get` of an existing unassigned entry and every refused `create` or `update` go to the turn's "refused" event, identical ones counted, written when the turn ends; a call of an agent that no longer exists is `vault.agent-not-found`. Entry names are unique across all agents (spec §5.2), so `name-taken` tells an agent that a name exists.
- `release(agentId, refs)`: for `vault run` only; decrypts the named values of entries assigned to the agent and `set`, with their programs, host and output mode, as `ReleasedValue`s; each result keeps the caller's ref, so the runner knows where the value goes. Codes: `not-found`, `field-not-found`, `value-missing`, `key-lost`, `decrypt-failed`. Contract: call it immediately before the launcher's `exec`, with nothing awaited in between, so the assignment and state are checked at that moment; drop the values after `exec`.
- `createVaultRunner({ vault, audit, launcher, clock, logger, onRunStarted, onRunEnded })` returns a `VaultRunner` (spec §5.3): `run(request)` checks the command, decrypts the values, starts the program with the launcher's `exec` (values only in its environment or on stdin, never in argv) and answers a `VaultRunStream` of frames: masked output (or none for "exit code only"), then `exit` or `error`. Order: command over `AUDIT_LIMITS`, then 4 runs per agent (`run-limit`), then `release`, then blocklist, program list, host; each refusal is a "run-rejected" event. A run writes "run-started" before `exec` and "run-finished" after its end. Time limit (default 300 s, at most 1800 s) and the abort signal kill the process; after 10 s without an answer from the launcher the stream ends with `run-failed` and exit code -1 in the audit. Without a launcher every run is `run-unavailable`.
- Masking (`run/masker.ts`): every released value, also as base64 (with the three byte shifts of a Basic-auth header), base64url, URL-encoded and JSON-escaped, also across chunk borders; a value start cut off at the end of the output is masked too. Masked output is capped at 1 MiB; the rest is drained and dropped.
- Blocklist (`run/command-checks.ts`): `printenv`, `env`, `set`, `gh auth token`, `gh auth status -t`, any argument under `/proc/` and a working directory under `/proc`. It and the host check (URL and `user@host:` arguments against the entry's host) are guards against mistakes, not a boundary: an allowed program reads config files and follows redirects.
- `openVaultCleanup({ db, audit, queries })`: only `onAgentDeleted`, which needs no key; the server registers it while `vault.key` is missing.
- `onAgentDeleted` first flushes the agent's open `ta vault` turns from the query bundler, then withdraws its assignments.
- `loadVaultKey(secretsDir)`, `VAULT_KEY_FILE`: reads `vault.key` (64 hex digits) once at start; `vault.key-missing` otherwise.
- `createVaultCipher(keyBytes)`, `VaultCipher`, `SealBinding`: seal and open a value bound to entry ID and field name (AAD); `keyId` names the key.
- `ReleasedValue`: a decrypted value; only `reveal()` shows it, strings, JSON and inspection show `[vault value]`.
- Key loss (§5.4): values sealed under another key count as unset and mark their field and entry `keyLost`; the user sets them again.
- Entry point `@taube-bot/vault/server-domain/testing`: `createTestVault()`, `turnOf()`, `githubEntry()`, `setValuesAsApp()`, `databaseContains()`, `CANARY`. `src/testing/process-launcher.ts` runs each exec as a real local process for the canary spec.

## Execution limits

The child uses the image PATH. Forwarding an agent-controlled search path would let a workspace executable shadow an approved command. An agent with root access can still replace programs inside its container.

On disconnect or timeout the runner requests KILL. The launcher client allows 30 seconds for the request, then the runner waits up to 10 seconds for the exit status. Dropping the stream after a failed kill cannot guarantee process termination. A missing exit status is recorded as -1.

If the final audit write fails, the caller receives a failure and the server logs the run ID. Startup recovery marks the open run interrupted. The original exit status and duration cannot be recovered.

## Tests

`bun nx test vault-server-domain`: crypto with tamper cases (wrong AAD, swapped fields, wrong key, truncated or flipped ciphertext), key loading, user and agent commands with their audit events, assignments, limits, release and key loss. `run/*.spec.ts`: checks, masking across chunks and encodings, output cap, time limit, abort mid-way, concurrency, audit pairs, and a canary across 20 real commands that must not show up in output, audit, logs or argv.
