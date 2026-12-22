# @taube-bot/chat/server-data

## Purpose

Drizzle tables and repositories of the chat (spec §9.4): chat sessions, the Taube runs of each session and the stored messages.

## Public API

- `chatSessions`, `chatRuns`, `chatMessages`, `chatNewSessionRequests`: the tables of migration `0007_chat`.
- `createNewSessionRequests(db)`: records each selected queue target in a transaction. `target` returns null for fresh, a concrete ID for a selected conversation, or undefined for the default.
- `createChatSessionRepository(db)`: insert, find and close sessions; insert, attach and end runs; find runs of a queue entry or by Taube request id (the hook for the restart reconcile).
- `createChatMessageRepository(db)`: idempotent `insert` (unique per request and role, and per Taube session and turn), `find`, `findOfRequest` and the newest-first page.

`history`, `session`, `rename`, `reopen` and `deleteSession` scope reads and writes to the agent. The message page supports session filtering and uses an index on session and message ID.

## Tests

`bun nx test chat-server-data`: idempotent saving and finding runs by request id on a migrated temp database.

`chainOf(agentId, sessionId)` finds the original chain of a sub-agent parent run within one agent.
