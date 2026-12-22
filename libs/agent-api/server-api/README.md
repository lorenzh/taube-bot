# @taube-bot/agent-api/server-api

## Purpose

The agent API as Hono routes for `ta` (spec §4, §8.2). The server mounts them at `/agent/v1` on the agent port, behind the subnet check.

## Public API

`POST /live` requires the container token and passes a validated verification event to `live(agent, event)`. The callback checks for a watcher and a running turn. Without it, the route returns `{ accepted: false }`.

- `createAgentApiRoutes({ service, logger })`: every route needs `Authorization: Bearer <container token>`; a refused call is `401` and logged without the header. Answers are `Cache-Control: no-store`; a failure is `{"error", "code"}`.
- `POST /notify` (8 KiB cap), `GET /vault`, `GET /vault/:name`, `POST /vault`, `PATCH /vault/:name` (256 KiB cap): no route sets or returns a secret value.
- `POST /vault-run` (512 KiB cap): `ta vault run`; answers `application/x-ndjson` frames of masked output and an `exit` or `error` frame. When the client goes away, the run's abort signal kills the program.
- Taube only, `403 agent-api.forbidden` for every other agent: `GET /agents`, `GET /chat/:agentId?before&limit`, and the proposal routes `POST /agents`, `PATCH|DELETE /agents/:id`, `PUT /global/instructions`, `PUT /global/setup` return a proposal number. Only authenticated app routes accept decisions.
- Bodies and queries are parsed with strict Zod schemas; a body over its cap is `413` before it is read.
- `AGENT_API_BASE_PATH`: the mount path.

The memory endpoint passes only the verified agent ID and a validated tool command to the chat service. The route rejects owner mutations and caller-supplied identities.

## Tests

`bun nx test agent-api-server-api`: the routes on the domain's fakes with the real vault and audit: the token on every route, the caps, strict input, forbidden before validation, no value in any answer; `vault-run-route.spec.ts` streams a run and kills it when a real client disconnects.

`GET /subagents` passes the verified token owner and status filter to the sub-agent summary port.

The skills endpoint passes the authenticated caller and a strictly validated skills command to the skill service. Owner operations such as approval are excluded.
