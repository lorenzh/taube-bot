# Sub-agent storage

## Purpose

Store Taube session metadata, lifecycle and bounded excerpts per agent (§9.5).

## Public API

`openRecords(db)` exposes get, save, list, page, header and active queries. The composite key is agent plus session ID.

Session deletion removes completed records and their search results. The deleted identifier pairs prevent snapshot replay. Header queries are limited to the requested conversation.

## Tests

`bun nx test subagents-server-data` exercises the migration and container isolation.
