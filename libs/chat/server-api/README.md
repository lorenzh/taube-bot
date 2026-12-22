# @taube-bot/chat/server-api

## Purpose

Hono routes of the chat (spec §9.4), mounted at `/api/chat` behind the session guard.

## Public API

- `createChatRoutes({ service, guard })`: `GET /:agentId` (state), `GET /:agentId/messages` (page), `GET /:agentId/messages/:id`, `POST /:agentId/messages` (201), `DELETE /:agentId/waiting/:requestId`, `POST /:agentId/stop`, `POST /:agentId/retry` (retries a failed container start) and `POST /:agentId/sessions` (204).
- `CHAT_API_PATH`, `SEND_BODY_MAX_BYTES`: the mount path and the body limit of a sent message.
- `ApiErrorCode`, `ErrorBody`: error answers `{ code }` with the HTTP status of each code.

`GET /:agentId/sessions?offset=0` returns up to 50 summaries. `PATCH /:agentId/sessions/:id` accepts a JSON title and `DELETE /:agentId/sessions/:id` removes the conversation. Both return 204. Message pages accept `chatSessionId` or `requestId` and return `canResume` when the selected session exists.

`createMemoryRoutes` requires the owner session guard and accepts a bounded JSON command. Memory responses disable caching.

`createContextRoutes` provides guarded owner commands for settings, policies, summary revisions, test runs, inspections and previews at `POST /api/context`.

## Tests

`bun nx test chat-server-api`: queuing a message, invalid input, the body limit and stop without a running turn.
