# @taube-bot/audit/server-data

## Purpose

Drizzle table and repository of the audit (spec §6). The repository has no update; deleting exists only for the one-year retention.

## Public API

- `auditEvents`: the append-only `audit_events` table.
- `createAuditRepository(db)`, `AuditRepository`: `insert`, `list` (newest first), `findOpenRuns`, `deleteBefore`.
- `AuditFilter`: filters of a list; `from` is inclusive, `to` exclusive.
- Entry point `@taube-bot/audit/server-data/testing`: `openMigratedTestDatabase()` for tests of other projects.

## Tests

No specs of its own: the repository runs in the specs of `audit-server-domain` on a migrated in-memory database (`bun nx test audit-server-domain`).
