# chat-web-data-access

The browser's side of the chat and the agent list (spec §9.4, §11.1, §11.5): talks to
`/api/chat` and `/api/agents`, follows the realtime stream and keeps what the pages show.
No components, no texts.

## Purpose

- `ChatApi` calls the chat routes and checks every answer against `@taube-bot/chat/contracts`.
- `ChatRealtime` is the app's one WebSocket. It opens with the first listener and closes 5 s after
  the last, so nothing connects while no chat page is open and a move between pages keeps it. The app provides it in the lazy chat
  route, next to `CHAT_SESSION`, so its code stays out of the initial bundle.
- `ChatStore` is the open chat: history in pages of 50, state, streamed answer and actions.
  `AgentListStore` is the agent list with container state and last message.

## Public API

`ChatStore.open(agentId)` loads the latest 50 messages across all sessions and selects a fresh draft after a pause. `loadSessions` and `loadMoreSessions` page through summaries. `selectSession` explicitly resumes a session on the next send. `renameSession`, `deleteSession` and `startNewSession` change the session list or selection. The message history and reconnect use the full agent timeline. `startNewSession(true)` suppresses memory for the new session. `send(content, replyTo?)` quotes routine replies in a fresh session. The container belongs to the whole agent. Streaming and the stop button follow the running session and request. The stop endpoint is still agent-wide.

`AgentCreateStore` loads logged-in backends and validates the draft against their options and `CreateAgentInput`. It submits once through `ChatApi.createAgent` and returns the server-assigned agent. Failed requests keep the draft. Target and creation requests time out after 15 seconds. A lost response can leave the agent created on the server, so the store never retries automatically.

`AgentSettingsStore` loads an agent and its available targets through `ChatApi.agent` and `ChatApi.targets`. It submits changed runtime settings through `ChatApi.updateAgent`. Agent reads, target lookups and updates time out after 15 seconds.

`AgentFileStore` loads one agent without a target lookup. It edits either the instruction or the setup script and validates the draft against the corresponding UTF-8 byte limit. Empty text clears the selected field. Unreadable setup scripts block editing. Before saving, the store checks the selected field again, including setup file status. A conflict preserves the draft and blocks writes until reload. The check and update are separate requests, so a change between them can still be overwritten.

`ProposalApi` refreshes pending changes, sends explicit decisions and loads or saves global files.

`SubagentApi` reads paginated lists, refreshes the visible detail, and requests a scoped stop. Unsubscribing cancels refreshes.

`ChatApi`, `ChatRealtime`, `CHAT_SESSION` (the token the app fills with its session),
`CHAT_SOCKET_FACTORY` (the token specs replace), `ChatStore`, `AgentListStore`, `CHAT_CLIENT_ERROR`
and the types of rows, phases, streamed answers and retry targets.

## Tests

`bun nx test chat-web-data-access` runs Vitest specs next to the code with a fake `ChatApi` that
follows the server's page rules and a fake socket. The browser flows are covered in `apps/web-e2e`.

## Skill requests

`SkillsApi` from `@taube-bot/chat/web-data-access/skills` serializes commands within each editor and validates replies from `/api/skills`.
It cancels pending requests when their view closes and returns only known error categories to
the UI. A cancelled client request may have already been applied by the server.

`LiveApi` handles cancellable live workspace requests, passkey verification and same-origin socket URLs. Terminal content stays in the mounted terminal.
