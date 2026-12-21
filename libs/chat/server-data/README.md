# @taube-bot/chat/server-data

## Purpose

Drizzle tables and repositories of the chat (spec §9.4): chat sessions, the Taube runs of each session and the stored messages.

## Public API

- `chatSessions`, `chatRuns`, `chatMessages`, `chatNewSessionRequests`: the tables of migration `0007_chat`.
- `createNewSessionRequests(db)`: marks the queue entries sent with "Neu beginnen"; `take` uses the mark up when the entry's turn plans its session.
- `createChatSessionRepository(db)`: insert, find and close sessions; insert, attach and end runs; find runs of a queue entry or by Taube request id (the hook for the restart reconcile).
- `createChatMessageRepository(db)`: idempotent `insert` (unique per request and role, and per Taube session and turn), `find`, `findOfRequest` and the newest-first page.

## Tests

`bun nx test chat-server-data`: idempotent saving and finding runs by request id on a migrated temp database.

`chainOf(agentId, sessionId)` finds the original chain of a sub-agent parent run within one agent.
