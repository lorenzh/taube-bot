# @taube-bot/audit/server-domain

## Purpose

The audit as the server sees it (spec §6): validates and appends events, lists pages, marks interrupted vault runs and deletes events after a year. Agents never reach it (spec §1.1).

## Public API

- `createAuditLog(options)` returns an `AuditLog`: `append`, `appendEntryChange` (refuses a change that names a secret field), `markInterruptedRuns` (at server start), `pruneExpired` (nightly), `list`.
- `openAuditLog({ db, clock })`: the same log on a migrated database, for other domains and the server.
- `AppendableEventInput`, `AuditLogOptions`, `OpenAuditLogOptions`: input and options.
- `createQueryBundler(audit)`, `QueryBundler`, `TurnKey`: turns the `vault list/get` calls of one agent turn into one "queried" event and its refused `vault get/create/update` calls into one "refused" event, identical refusals counted; open bundles are lost on a restart.

## Tests

`bun nx test audit-server-domain`: specs for the log, the paging and the bundler. Test fixtures live in `src/testing/`.
