# @taube-bot/agent-api/server-domain

## Purpose

What an agent may do through `ta` (spec §4.2, §8.2), without HTTP: the token check, `ta notify` with its limit, `ta vault` and `ta vault run`, the commands only Taube may use, and the end of a turn that writes the vault audit's bundle.

## Public API

- `createAgentApiService(deps)` returns an `AgentApiService`: `authenticate(header)`, `notify`, `vault` (`list`, `get`, `create`, `update`), `vaultRun`, `requireTaube`, `listAgents`, `chatHistory`, `proposeChange`, `onTurnEnded`, `onAgentDeleted`.
- `AgentApiDependencies`: the ports (token check of the container control, agents, chat page, queue, container state, vault, vault runner (`undefined` without `vault.key`: runs answer `vault.key-missing`), query bundler, push, clock, logger).
- Tokens over 128 characters or with characters outside base64url are refused before the lookup. Every Taube command starts with `requireTaube`: another agent gets `agent-api.forbidden` before its input is read.
- `ta notify`: a sliding window of 30 per agent and hour, a refused call is not counted, sub-agents share their main agent's count.
- The turn of a `ta vault` call comes from the queue's `sent` entry of the agent (its request ID and Taube session), never from the request. `onTurnEnded` flushes that turn's bundle with a link to the turn and the agent's calls made while no turn ran (`OUTSIDE_TURN`: no link and no Taube session, `null`). Open bundles are lost when the server restarts.
- `ta agents create|update|delete` and `ta global …` answer `agent-api.not-available` to Taube until the proposals exist (spec §4.3).
- Entry point `@taube-bot/agent-api/server-domain/testing`: `createTestAgentApi(world)` with the vault's test world, a fake token check and queue.

## Tests

`bun nx test agent-api-server-domain`: authentication, the notify limit (also 40 calls at once), forbidden for non-Taube, vault calls with their audit events at the end of a turn.
