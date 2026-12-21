# @taube-bot/audit/server-api

## Purpose

The read-only route of the audit (spec §6). It has no route that changes or deletes events, and the agent API never mounts it.

## Public API

- The optional `hasSubagent(agent, id)` lookup selects a sub-agent link only when that agent owns the reported session. Otherwise the turn link is kept.
- `createAuditRoutes({ audit, guard, hasSubagent })` returns a Hono app; `guard` must let only the logged-in user through (`requireSession`).
- `AUDIT_API_PATH` (`/api/audit`): where the app API mounts it.

| Method and path  | Auth    | Answer                                                                              |
| ---------------- | ------- | ----------------------------------------------------------------------------------- |
| `GET /api/audit` | session | `AuditPage`, newest first; `400` with a `shared.invalid-input` code for a bad query |

## Tests

`bun nx test audit-server-api`: `audit-routes.spec.ts`.
