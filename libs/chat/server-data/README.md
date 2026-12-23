# @taube-bot/chat/server-data

## Purpose

Drizzle tables and repositories of the chat (spec §9.4): chat sessions, the Taube runs of each session and the stored messages.

## Public API

- `chatSessions`, `chatRuns`, `chatMessages`, `chatNewSessionRequests`: the tables of migration `0007_chat`.
- `createNewSessionRequests(db)`: records each selected queue target in a transaction. `target` returns null for fresh, a concrete ID for a selected conversation, or undefined for the default.
- `createChatSessionRepository(db)`: insert, find and close sessions; insert, attach and end runs; find runs of a queue entry or by Taube request id (the hook for the restart reconcile).
- `createChatMessageRepository(db)`: idempotent `insert` (unique per request and role, and per Taube session and turn), `find`, `findOfRequest` and the newest-first page.

`sections` resolves section starts for one batch of messages through `chat_sections`. An insert trigger records the first message of each section and its previous anchor in the same conversation. Migration 0020 backfills earlier rows. Deleting another session leaves these links intact. `history` returns the number of sections. `history`, `session`, `rename`, `reopen` and `deleteSession` scope reads and writes to the agent. The message page supports session filtering and uses an index on session and message ID.

`memoryRepository` stores the current revision, version snapshots and proposals. FTS5 indexes only current rows. Scope, status and date filters precede pagination. Migration 0023 stores a suppression marker for each distinct deleted revision value or rejected suggestion. The marker contains the scope, normalized length and a scope-specific SHA-256 digest. These are private matching data and may reveal guessable values. Pending global proposals use the proposing agent’s scope until approval. Agent summary tools filter suppressed matches within each page and can return an empty page with a continuation offset.

`contextRepository` stores settings, queued work, summary revisions and dispatch evidence. `callSummaryProvider` talks to a local Unix socket with bounded reads.

## Tests

`bun nx test chat-server-data`: idempotent saving and finding runs by request id on a migrated temp database.

`chainOf(agentId, sessionId)` finds the original chain of a sub-agent parent run within one agent.
