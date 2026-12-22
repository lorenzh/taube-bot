# chat-web-feature

The agent list and the chat as pages (spec §11.1): they join `chat-web-data-access` and
`chat-web-ui` and own the texts of the Transloco scope `chat` (German and English).

## Purpose

- `AgentListPage` lists every agent with its state and last message.
- `AgentCreatePage` creates a bot and opens its chat. The optional instructions field highlights Markdown as the owner types. The form shares backend and working mode choices with the settings page.
- `ChatPage` opens the chat of the agent in `:id`: history in pages of 50, status line, streamed
  answer, waiting messages, "Stopp", the session history drawer, "Erneut versuchen" and the
  reason of a failed action. All pages load on demand.
  The drawer groups sessions by day, allows rename and confirmed deletion, and opens an individual conversation. After idle, the next message starts fresh unless a session was explicitly selected.
  Switching sessions keeps up to 20 inactive drafts in memory for the current agent page only. Deleting a session drops its draft.
- The app joins the routes with the auth session (`CHAT_SESSION`) in `apps/web/src/app/chat.routes.ts`.

## Public API

The Taube chat shows pending proposals as text. `GlobalEditor` lets the owner edit global instructions and setup directly in server settings.

The chat menu opens the agent's sub-agent list with `?subagents=1`. A detail link uses `?subagent=<session-id>`. The main draft survives switching views.

The app can provide `VAULT_REQUESTS` to show another feature's request cards in the thread. Their `agent` input names the open chat. The query parameter `request` locates and highlights the corresponding turn from an audit link.

`chatRoutes` loads the agent list at `''`, the creation form at `create-agent`, the chat at `agents/:id` and per-agent settings at `agents/:id/settings` on demand. The settings page links to separate `instructions` and `setup` pages under that route. Each page opens directly in an editor that highlights Markdown or Bash as the owner types. The owner can change or clear one field at a time. Saving the setup file does not run it. Changes may require a new session to take effect. The settings page asks for confirmation before saving a backend, model or effort change.

## Tests

`bun nx test chat-web-feature` runs Vitest specs of the pages against a fake API and a
realtime stream the spec drives. The flows in a browser are covered in `apps/web-e2e`.
