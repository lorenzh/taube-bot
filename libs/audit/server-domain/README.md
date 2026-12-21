# @taube-bot/audit/server-domain

## Purpose

The audit as the server sees it (spec §6): validates and appends events, lists pages, marks interrupted vault runs and deletes events after a year. Agents never reach it (spec §1.1).

## Public API

- `createAuditLog(options)` returns an `AuditLog`: `append`, `appendEntryChange` (refuses a change that names a secret field), `markInterruptedRuns` (at server start), `pruneExpired` (nightly), `list`.
- `openAuditLog({ db, clock })`: the same log on a migrated database, for other domains and the server.
- `AppendableEventInput`, `AuditLogOptions`, `OpenAuditLogOptions`: input and options.
- `createQueryBundler({ audit, clock, logger })`, `QueryBundler`, `QueryBundlerOptions`, `TurnKey` (`taubeSessionId` is `null` for calls outside a turn), `QUERY_BUNDLER_LIMITS`: turns the `vault list/get` calls of one agent turn into one "queried" event and its refused `vault get/create/update` calls into one "refused" event, identical refusals counted; open bundles are lost on a restart.
  - Bounds: a turn lists at most 256 queries and 256 distinct refusals; `overflow` counts the calls past them. At most 64 turns are open; a new one flushes the least recently used. A turn idle for 2 hours is flushed at the next call. Evicted and expired turns are written without a link, never dropped.
  - `flush` and `flushAgent` return the audit's result; a refused event is logged with type, agent, turn and code, never its payload. The vault calls `flushAgent` when an agent is deleted.
  - For T60 (agent API): the server derives `TurnKey.turnId` from the turn it runs. Never take it from the agent's request: an agent that names its own turns could open many and spread its calls over them.

## Tests

`bun nx test audit-server-domain`: specs for the log, the paging and the bundler. Test fixtures live in `src/testing/`.
