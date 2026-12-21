# Sub-agent observation

## Purpose

Observe Taube sessions owned by running agents. Keep scope, parentage, prompt and result across restarts.

## Public API

`openSubagents` supplies connect, disconnect, list, summary, header, has and stop. The audit uses `has(agent, id)` to check ownership of a reported session before linking to its card. The caller implements the activity, queue feedback and current chat chain ports.

## Tests

`bun nx test subagents-server-domain` checks attribution, timeout, failure, container loss and duplicate snapshots.

## Integration

The authenticated app reads `GET /api/subagents/:agent` and stops a child with `POST /api/subagents/:agent/:id/stop`. App and CLI lists return up to 50 records per page, active first. Use the query parameter `offset` or `ta subagents --offset N` to continue. While visible, refresh the list within 15 seconds to renew live events. A container shares at most four streams. Tool summaries store only the operation kind. The list and the detail UI are separate work. The queue currently reports into the chat chain. Routine-specific routing depends on the routines domain.
