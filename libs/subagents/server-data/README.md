# Sub-agent storage

## Purpose

Store Taube session metadata, lifecycle and bounded excerpts per agent (§9.5).

## Public API

`openRecords(db)` exposes get, save, list, page, header and active queries. The composite key is agent plus session ID.

## Tests

`bun nx test subagents-server-data` exercises the migration and container isolation.
