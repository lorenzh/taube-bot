# @taube-bot/chat/contracts

## Purpose

Shared schemas, limits and error codes of the chat of an agent (spec §9.4), used by the server and the app.

## Public API

`Subagent` validates the stored fields rendered in chat. `SubagentDetail` contains the same row and optional live history with projected tool events.

- `ChatMessage`, `ChatTool`, `ChatPage`, `ChatPageQuery`, `ChatState` (with the container's `ChatContainer` and the `setupOutput` of a failed start), `WaitingEntry`, `SendMessageInput`: Zod schemas and their types.
- `CHAT_ROLES`, `CHAT_MESSAGE_STATUSES` (`complete`, `aborted`, `failed`), `SEND_MODES` (`continue`, `new`).
- `HANDOVER`: the handover limits (last 10 messages, at most 4,000 characters) and its title.
- `CHAT_EVENTS`: realtime events `chat.delta`, `chat.message`, `chat.turn`, `chat.entry` and `chat.container`; texts above 8,000 characters are split or omitted, and tool calls are omitted when a message event would pass 64 KiB.
- `AgentIdParam`, `RequestIdParam`: checks of the IDs in route paths.
- `CHAT_ERROR`: error codes of the chat domain.

## Tests

`bun nx test chat-contracts`: schema defaults and limits.
