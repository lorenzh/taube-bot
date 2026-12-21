# @taube-bot/agents/server-api

## Purpose

Thin Hono routes of `/api/agents` (spec §9.1). They validate the body, call the agents service and map error codes to HTTP statuses.

## Public API

`createAgentsRoutes({ service, guard, targets })` returns a Hono app; `guard` runs before every route (the server passes the session check). The server supplies the current ready targets through `targets()`. Explicit model and effort IDs must be advertised by the selected backend. Clearing a selection remains possible while offline from a provider.

| Method and path          | Auth    | Answer                     |
| ------------------------ | ------- | -------------------------- |
| `GET /api/agents`        | session | `Agent[]`                  |
| `GET /api/agents/:id`    | session | `Agent`                    |
| `POST /api/agents`       | session | `201` with the new `Agent` |
| `PATCH /api/agents/:id`  | session | the changed `Agent`        |
| `DELETE /api/agents/:id` | session | `204`                      |

Also exported: `AgentsRoutesOptions`, and the types `ApiErrorCode` and `ErrorBody` of the error answers.

## Tests

`bun nx test agents-server-api`: `agents-routes.spec.ts` drives the routes with Hono's `request()`.
