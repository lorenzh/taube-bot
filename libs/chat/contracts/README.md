# @taube-bot/chat/contracts

## Purpose

Shared schemas, limits and error codes of the chat of an agent (spec §9.4), used by the server and the app.

## Public API

`LiveActivity` validates the request ID and the most recent `LIVE_TOOLS_MAX` tool calls of an active run.

`Subagent` validates the stored fields rendered in chat. `SubagentDetail` contains the same row and optional live history with projected tool events.

- `ChatMessage`, `ChatTool`, `ChatPage`, `ChatPageQuery`, `ChatState` (with the container's `ChatContainer` and the `setupOutput` of a failed start), `WaitingEntry`, `SendMessageInput`: Zod schemas and their types.
- `CHAT_ROLES`, `CHAT_MESSAGE_STATUSES` (`complete`, `aborted`, `failed`), `SEND_MODES` (`continue`, `new`).
- `HANDOVER`: the handover limits (last 10 messages, at most 4,000 characters) and its title.
- `CHAT_EVENTS`: realtime events `chat.delta`, `chat.message`, `chat.turn`, `chat.entry` and `chat.container`; texts above 8,000 characters are split or omitted, and tool calls are omitted when a message event would pass 64 KiB.
- `AgentIdParam`, `RequestIdParam`: checks of the IDs in route paths.
- `CHAT_ERROR`: error codes of the chat domain.

`ChatSessionPage` contains summaries in descending activity order. `ChatSessionQuery` validates the offset and `RenameChatSession` limits titles to 100 UTF-16 units. `ChatPageQuery` optionally selects a session by ID or by a request in that session. `SendMessageInput.chatSessionId` selects the conversation to continue. Pass `explicitResume: false` for normal input that should start fresh after a pause.

`ChatState.runningSessionId` identifies the turn receiving deltas, independently of the default conversation. Waiting feedback carries its target session ID. Unassigned routines have no selected session.

`MemoryCommand` describes owner operations. `MemoryTool` accepts only scoped reads and proposals. Both use `MemoryResult` for pages and typed conflicts.

`ContextCommand` and `ContextResult` validate settings, summary revisions and inspection data. `withoutMemory` is valid only on fresh sends.

## Tests

`bun nx test chat-contracts`: schema defaults and limits.
