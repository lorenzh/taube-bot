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

`AgentCreateStore` loads logged-in backends and validates the draft against their options and `CreateAgentInput`. It submits once through `ChatApi.createAgent` and returns the server-assigned agent. Failed requests keep the draft. Target and creation requests time out after 15 seconds. A lost response can leave the agent created on the server, so the store never retries automatically.

`AgentSettingsStore` loads an agent and its available targets through `ChatApi.agent` and `ChatApi.targets`. It keeps unsaved edits separate and sends changed fields through `ChatApi.updateAgent`. An empty instruction clears it. The store rejects edits above 16 KiB in UTF-8 and keeps the draft after failed saves. Agent reads, target lookups and updates time out after 15 seconds.

`ProposalApi` refreshes pending changes, sends explicit decisions and loads or saves global files.

`SubagentApi` reads paginated lists, refreshes the visible detail, and requests a scoped stop. Unsubscribing cancels refreshes.

`ChatApi`, `ChatRealtime`, `CHAT_SESSION` (the token the app fills with its session),
`CHAT_SOCKET_FACTORY` (the token specs replace), `ChatStore`, `AgentListStore`, `CHAT_CLIENT_ERROR`
and the types of rows, phases, streamed answers and retry targets.

## Tests

`bun nx test chat-web-data-access` runs Vitest specs next to the code with a fake `ChatApi` that
follows the server's page rules and a fake socket. The browser flows are covered in `apps/web-e2e`.
