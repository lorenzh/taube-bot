# @taube-bot/queue/server-data

## Purpose

Drizzle table and repository of the queue (spec §2.3). The agent is referred to by its ID only: there is no foreign key between domains. Times are UTC ISO strings.

## Public API

- `queue`, `QueueRow`, `NewQueueRow`: the `queue` table.
- `createQueueRepository(db)`, `QueueRepository`: `insert`, `findByRequestId`, `findByTaubeSessionId`, `listOfAgent`, `listByStatus`, `update` (only while the entry has the expected status), `countCreatedAfter`, `removeAgent`; `QueueChanges` never writes ID, agent, kind or creation time.

## Tests

`bun nx test queue-server-data`: `queue-repository.spec.ts` on an in-memory database.
