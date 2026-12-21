# @taube-bot/vault/server-api

## Purpose

The app's routes of the vault (spec §5.2, §11.3). Only the logged-in user reaches them; no route reads a secret value back (spec §5.1 rule 4). The agent API never mounts them.

## Public API

- `createVaultRoutes({ vault, guard })`: a Hono app; `guard` must be the session check (`requireSession`). Bodies over `VAULT_BODY_MAX_BYTES` (8 MiB) are refused with 413; every answer has `Cache-Control: no-store`.
- `createVaultUnavailableRoutes(guard)`: answers every call with 503 `vault.key-missing` while `vault.key` is missing.
- `VAULT_API_PATH` (`/api/vault`), `VaultErrorBody`, `VaultApiErrorCode`.

| Method and path                            | Auth    | Answer                                  |
| ------------------------------------------ | ------- | --------------------------------------- |
| `GET /api/vault`                           | session | `VaultEntry[]`                          |
| `GET /api/vault/:id`                       | session | `VaultEntry`                            |
| `POST /api/vault`                          | session | `201` `VaultEntry` in state `requested` |
| `PATCH /api/vault/:id`                     | session | `VaultEntry`                            |
| `PUT /api/vault/:id/values`                | session | `VaultEntry` (never the values)         |
| `POST /api/vault/:id/reject`               | session | `VaultEntry` in state `rejected`        |
| `PUT /api/vault/:id/assignments/:agent`    | session | `VaultEntry`                            |
| `DELETE /api/vault/:id/assignments/:agent` | session | `VaultEntry`                            |
| `DELETE /api/vault/:id`                    | session | `204`                                   |

Errors answer `{ code }` with a `vault.*` or `shared.invalid-input` code.

## Tests

`bun nx test vault-server-api`: `vault-routes.spec.ts`.
