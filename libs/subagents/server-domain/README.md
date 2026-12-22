# Sub-agent observation

## Purpose

Observe Taube sessions owned by running agents. Keep scope, parentage, prompt and result across restarts.

## Public API

`detail(agent, id)` reads the stored record and fetches the conversation under its original scope while the container is available.

`openSubagents` supplies connect, disconnect, list, summary, header, has and stop. The audit uses `has(agent, id)` to check ownership of a reported session before linking to its card. The caller implements the activity, queue feedback and current chat chain ports.

The session-scoped header and deleteSession operation keep sub-agent results tied to their originating conversation. Active children prevent deletion.

## Tests

`bun nx test subagents-server-domain` checks attribution, timeout, failure, container loss and duplicate snapshots.

## Integration

The authenticated app reads `GET /api/subagents/:agent` and stops a child with `POST /api/subagents/:agent/:id/stop`. App and CLI lists return up to 50 records per page, active first. Use the query parameter `offset` or `ta subagents --offset N` to continue. While visible, refresh the list within 15 seconds to renew live events. A container shares at most four streams. Tool summaries store only the operation kind. The chat asks for cards with `?view=cards&since=<time>`, which skips stream renewal. The list includes active sessions and sessions finished in the last 30 days. Opening a card or detail reads `GET /api/subagents/:agent/:id`. A missing live conversation yields a stored prompt and result excerpt. The queue currently reports into the chat chain. Routine-specific routing depends on the routines domain.
