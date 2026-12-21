# @taube-bot/launcher/server-api

## Purpose

The launcher API for the network `control` (spec §8.1): Hono routes in front of the launcher operations. Every request needs the shared secret and a body of at most 1 MiB; logs hold method, path and status, never a body.

## Public API

`createLauncherApi({ launcher, secret, logger })` returns a Hono app. Routes come from `LAUNCHER_ROUTES` of `@taube-bot/platform/launcher-contracts`; all need `Authorization: Bearer <launcher.secret>`.

| Method and path                         | Answer                              |
| --------------------------------------- | ----------------------------------- |
| `GET /host`                             | `HostInfo`                          |
| `GET /containers`                       | `{ containers: ContainerStatus[] }` |
| `GET /events`                           | NDJSON stream of `LauncherEvent`    |
| `POST /containers/:name/ensure`         | `EnsureResponse` (create or reuse)  |
| `POST /containers/:name/recreate`       | `EnsureResponse`                    |
| `POST /containers/:name/start`, `/stop` | `204`                               |
| `DELETE /containers/:name`              | `204`                               |
| `POST /containers/:name/exec`           | NDJSON stream of `ExecFrame`        |
| `POST /execs/:execId/input`, `/kill`    | `204`                               |

Container names other than `agent-<id>` and `login-<backend>` are forbidden.

## Tests

`bun nx test launcher-server-api`: `launcher-api.spec.ts` runs the routes against a fake launcher.
