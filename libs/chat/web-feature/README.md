# chat-web-feature

The agent list and the chat as pages (spec §11.1): they join `chat-web-data-access` and
`chat-web-ui` and own the texts of the Transloco scope `chat` (German and English).

## Purpose

- `AgentListPage` lists every agent with its state and last message.
- `AgentCreatePage` creates a bot and opens its chat. The optional instructions field highlights Markdown as the owner types. The form shares backend and working mode choices with the settings page.
- The monitor button opens a live workspace next to chat or full-screen on phones. A fresh passkey protects tool activity, workspace files, xterm and noVNC. Leaving the view closes its sockets. A shell ends explicitly or on server timeout.
- `ChatPage` opens the chat of the agent in `:id`: history in pages of 50, status line, streamed
  answer, waiting messages, "Stopp", the session history drawer, "Erneut versuchen" and the
  reason of a failed action. All pages load on demand.
  The drawer groups sessions by day, allows rename and confirmed deletion, and jumps to the latest section without changing the send destination. Only Resume switches the composer to a previous session. Message links use `?messageId=`, request links use `?request=` and the session drawer uses `?session=`. Each jump loads older pages as needed. After idle, the next message starts fresh unless a session was explicitly selected.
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

## Memory and context

The lazy `memory` pages have a separate translation scope. Global records and server configuration are under `/memory` and `/memory/settings`. Each agent has its own `memory`, `summaries` and `context` routes. Inherited global records link to the global editor. Updates and restores carry the visible version to prevent stale writes.

The inspector previews a fresh start by default. A request or session reference loads a historical snapshot instead. Only identifiers belong in links. The editor retrieves source text from the chat API, and searches, drafts and snapshots stay out of browser storage. The UI renders remembered text as plain text.

## Skills

The lazy pages at `/skills` and `/agents/:id/skills` manage global and agent-specific skills.
The browser passes a search query, repository or pasted command to the server for inspection.
It renders skill files as plain text and sends each selected installation separately with its
repository, name and commit. An inherited skill can be disabled or replaced for one agent.
A local edit copies only SKILL.md. The global list shows requests across all agents. The chat
refreshes requests from its own agent when it opens and when the running turn changes.

The desktop toolbar renders before the noVNC module loads. The Bun patch for noVNC 1.7.0 keeps optional H.264 negotiation off because the module otherwise awaits a device decoder probe before opening the socket. The desktop uses standard RFB encodings. When upgrading noVNC, run the mobile test with a stalled decoder before removing the patch.
