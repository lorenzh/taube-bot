# Development Guide

## Requirements

- [Bun](https://bun.sh) in the version that `package.json` names in `packageManager`.
- Chrome or Chromium for the E2E tests. Playwright installs its own build with `bunx --bun playwright install chromium`.
- Node.js is not needed. `bunfig.toml` sets `[run] bun = true`, so Nx, the Angular builder, Vitest and Playwright run on Bun even where Node.js is installed.

## Setup

```sh
bun install --frozen-lockfile
bun run dev
```

`bun run dev` starts both projects in watch mode:

| Project  | URL                   | Notes                                                                                            |
| -------- | --------------------- | ------------------------------------------------------------------------------------------------ |
| `web`    | http://localhost:4200 | Angular dev server; `proxy.conf.json` forwards `/api` to the server                              |
| `server` | http://localhost:8080 | `bun --watch apps/server/src/main.ts`; `PORT` overrides the port; the agent API listens on :8081 |

In dev mode the server keeps its data in the git-ignored `tmp/dev-data` unless `TAUBE_BOT_DATA` names another folder; E2E (the `server:start` target) uses `tmp/e2e-data`. On the host `DATA` defaults to `/srv/taube-bot`.

The start page shows whether the server answers on `/api/health`.

## Server environment

The server reads these variables once at start (`loadConfig` in `libs/platform/server-kit`). An invalid value stops the start and the message names the variable. An empty value counts as unset.

| Variable               | Default                        | Meaning                                                                                                                                                      |
| ---------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `TAUBE_BOT_DATA`       | `/srv/taube-bot`               | `DATA` directory on the host (spec §3.1); absolute path                                                                                                      |
| `TAUBE_BOT_SECRETS`    | `/etc/taube-bot/secrets`       | Directory of the vault key and launcher secret, outside `DATA`; absolute path                                                                                |
| `TAUBE_BOT_MIGRATIONS` | the repository's `migrations/` | Folder of the SQL migrations the server applies at start; absolute path; required when `NODE_ENV=production`, because the compiled binary has no source tree |
| `TAUBE_BOT_WEB`        | none                           | Folder of the built web app (`dist/apps/web/browser`); when set, the app port serves it besides `/api`; the server image sets it                             |
| `PORT`                 | `8080`                         | App API port (network `edge`)                                                                                                                                |
| `AGENT_PORT`           | `8081`                         | Agent API port (network `agents`); must differ from `PORT`                                                                                                   |
| `AGENT_SUBNET`         | none                           | CIDR of the `agents` network, e.g. `172.20.0.0/16`; required when `NODE_ENV=production`; without it only loopback may call the agent API                     |
| `EDGE_SUBNET`          | none                           | CIDR of the `edge` network of nginx; required when `NODE_ENV=production`; only a peer in it may name the client in `X-Forwarded-For`                         |
| `PUBLIC_ORIGIN`        | `http://localhost:4200`        | Public origin, e.g. `https://bot.example.com`; required when `NODE_ENV=production`; the only origin of state-changing requests; its host is the passkey rpID |
| `LAUNCHER_URL`         | `http://launcher:9000`         | Origin of the launcher API (network `control`)                                                                                                               |
| `LOG_LEVEL`            | `info`                         | `debug`, `info`, `warn` or `error`                                                                                                                           |
| `NODE_ENV`             | `development`                  | `development`, `test` or `production`                                                                                                                        |

## Launcher

`apps/launcher` is the only service with Docker access (see [Architecture](architecture.md#launcher)). Its tests run against a fake Docker Engine API on a temporary unix socket and need no Docker. To run the launcher itself you need a Docker Engine 25 or newer and access to its socket:

```sh
mkdir -p /tmp/taube-bot-dev/secrets
openssl rand -hex 32 > /tmp/taube-bot-dev/secrets/launcher.secret
TAUBE_BOT_SECRETS=/tmp/taube-bot-dev/secrets TAUBE_BOT_DATA=/tmp/taube-bot-dev/data bun nx serve launcher
curl -H "Authorization: Bearer $(cat /tmp/taube-bot-dev/secrets/launcher.secret)" http://localhost:9000/host
```

`ensure` needs the image `taube-bot/agent:current` on the host, the Docker network `agents`, and the bind sources below `TAUBE_BOT_DATA` (`workspaces/<id>`, `homes/<id>`, `global`, `cred/codex`, `cred/grok`); the launcher never pulls an image and Docker does not create bind sources. The launcher refuses a bind source that is a symlink or has a symlink above it below `TAUBE_BOT_DATA`.

| Variable            | Default                  | Meaning                                                                                                                          |
| ------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `TAUBE_BOT_DATA`    | `/srv/taube-bot`         | `DATA` as a path on the host; Docker resolves bind sources there, the launcher reads it read-only at the same path to check them |
| `TAUBE_BOT_SECRETS` | `/etc/taube-bot/secrets` | Directory with `launcher.secret` (at least 32 characters); the launcher does not start without it                                |
| `DOCKER_SOCKET`     | `/var/run/docker.sock`   | Docker Engine API socket                                                                                                         |
| `PORT`              | `9000`                   | Launcher API port (network `control`)                                                                                            |
| `LOG_LEVEL`         | `info`                   | `debug`, `info`, `warn` or `error`                                                                                               |

## Commands

Nx runs every task. Call it as `bun nx …`; the root scripts are shortcuts.

| Task                             | Command                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------ |
| Dev mode (app and server)        | `bun run dev`                                                                  |
| Lint, typecheck and format check | `bun run check`                                                                |
| Format all files                 | `bun run format`                                                               |
| All unit tests                   | `bun run test`                                                                 |
| Integration tests (real Taube)   | `bun run integration`                                                          |
| Server unit tests                | `bun nx test server`                                                           |
| Tests of one library             | `bun nx test shared-contracts`                                                 |
| Migration after a schema change  | `bun run db:generate`                                                          |
| Better Auth schema               | `bun run auth:generate`                                                        |
| Import rules and architecture    | `bun nx test workspace-rules`                                                  |
| App unit tests                   | `bun nx test web`                                                              |
| E2E tests                        | `bun run e2e`                                                                  |
| Build app and server binary      | `bun run build`                                                                |
| Server binary for Linux on ARM64 | `bun nx build server -c linux-arm64`                                           |
| Launcher (needs Docker)          | `bun nx serve launcher`                                                        |
| Launcher binary for Linux, ARM64 | `bun nx build launcher -c linux-arm64`                                         |
| Launcher tests (fake Docker)     | `bun nx run-many -t test -p launcher 'launcher-*' platform-launcher-contracts` |
| Project graph                    | `bun nx graph`                                                                 |

Build output goes to `dist/`: the app to `dist/apps/web`, the server and the launcher as single executables to `dist/apps/server/server` and `dist/apps/launcher/launcher`, and the server's admin CLI to `dist/apps/server/taube-bot-admin`.

## Database and migrations

The server keeps its data in SQLite at `DATA/db/taube-bot.sqlite` and talks to it through Drizzle on `bun:sqlite` (`libs/platform/db`).

- **Schemas:** each domain declares its tables in `libs/<domain>/server-data/src/**/*.schema.ts`; tables of the platform itself go in `libs/platform/db/src/schema/*.schema.ts`. `drizzle.config.ts` collects every file that matches; a file with another name is not part of the database.
- **Change a schema:** edit the `*.schema.ts` file, run `bun run db:generate` and commit the new SQL file in `migrations/` together with `migrations/meta/`. Give it a name with `bun run db:generate --name <what-changed>`.
- **Never edit a checked-in migration.** A release may already have applied it. Fix a mistake with a new migration. Do not use `drizzle-kit push` outside of tests.
- **Keep the journal linear.** When `main` gained migrations while your branch added one, rebase on `main` and generate yours again: delete your SQL file, its snapshot in `migrations/meta/` and its entry in `migrations/meta/_journal.json`, then run `bun run db:generate`. Otherwise two migrations build on the same snapshot.
- **Server start:** before the server takes requests, it applies every migration of the journal whose file hash is not yet recorded in `__drizzle_migrations`, in journal order. It first copies the database to `DATA/backup/pre-migration-<UTC time in ms>.sqlite` with `VACUUM INTO` (`-1`, `-2`, … when that name exists), then runs all pending migrations in one transaction and, after each, fails on rows that now point to missing rows (orphans that existed before are left alone). When a step fails, the database stays unchanged and both APIs answer 503; `/api/health` names the code (`db.migration-failed`, `db.backup-failed` or `db.migrations-unreadable`), the migration or step (`(read)`, `(backup)`, `(setup)`, `(commit)`) and the cause. The way back is the old server image plus that copy.
- **CI:** runs `bun run db:generate` and fails when it writes anything to `migrations/`, that is when a schema and the migrations differ.
- **Tests:** `openMemoryDatabase()` gives a fresh database in memory; `runMigrations()` builds a schema from a migrations folder.

## Authentication

Login uses passkeys only, through Better Auth with its passkey plugin (`libs/auth`). The first start writes a setup token to the server log (`"msg":"no passkey yet: …","setupToken":…`); it is valid for 30 minutes and registers one passkey. Every start before the first passkey writes a new one. In dev mode the app runs on http://localhost:4200, so passkeys use the rpID `localhost`.

- **Recovery:** `taube-bot-admin setup-token` (from source: `bun apps/server/src/admin.ts setup-token`) prints a fresh token. It replaces any older one.
- **Better Auth schema:** `libs/auth/server-data/src/better-auth.schema.ts` is generated by Better Auth's `auth` CLI from the options in `better-auth-schema-options.ts`. After a change of those options or a Better Auth update, run `bun run auth:generate`, then `bun run db:generate`. Do not edit the generated file.
- **Other routes:** protect them with `requireSession` from `@taube-bot/auth/server-api`; it puts `{ userId, sessionId }` into `c.var.authSession`. `/api/health` stays public; `/api/agents` is behind it. Tests of such routes sign in with a software passkey from `@taube-bot/auth/server-api/testing` (see `apps/server/src/server-app.spec.ts`). The WebSocket at `/ws` (`@taube-bot/platform/realtime/server`) checks origin and session on upgrade; a domain sends events through the hub of `apps/server/src/realtime.ts` after adding their schemas to `APP_EVENTS` (see [Architecture](architecture.md#realtime)).

## Before you propose a change

1. Write the test first (see [Testing](testing.md)).
2. Run `bun run check`, `bun run test`, `bun run integration` and `bun run e2e`.
3. Use a Conventional Commits title: `type(scope)!: description` with `feat`, `fix`, `docs`, `refactor`, `test`, `build`, `ci` or `chore`. `!` only for breaking changes.

## CI

`.github/workflows/ci.yml` runs on every push to `main` and on every pull request:

1. `bun install --frozen-lockfile`
2. Playwright's Chromium with system dependencies
3. `bun nx format:check`
4. `bun run db:generate`; fails when it writes a new migration
5. `bun nx run-many -t lint typecheck test build`
6. `bun nx run-many -t integration`: the chat against the real Taube CLI and its test adapter (spec §13); Nx caches the target like `test`, so an unchanged lib is not run again
7. `bun nx e2e web-e2e` with `CI=true`

There is no Node.js setup step. Nx caches `build`, `test` and `typecheck` locally.

## Troubleshooting

| Symptom                                                                | Fix                                                              |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Playwright cannot start its browser on a machine with its own Chromium | Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to that browser        |
| Nx reports a database or `FOREIGN KEY` error after killed processes    | `bun nx reset`                                                   |
| `nx format:check` fails without a `main` branch                        | Run it inside the git checkout; Nx compares against `main`       |
| Port 8080 or 4200 is busy                                              | Stop the old dev server; locally Playwright reuses a running one |

### Browser checks with the test adapter

Run `CI=true ADAPTER_COMPOSE=1 bun nx e2e web-e2e` on Linux with Docker Compose and Chromium. The adapter scenario uses a fresh Compose project for each viewport. A loopback port serves the built app and a separate migrated database under a temporary directory. The simulated launcher acknowledges bootstrap operations and routes Taube calls to the pinned CLI and its test adapter. It has no Docker socket or provider login. The test verifies an actual live answer and its saved version after reload. The same scenario runs directly on Linux without `ADAPTER_COMPOSE`.

Other browser scenarios share the development server and use dedicated fixtures for lifecycle states, approvals and push permission. Real engine and provider checks remain separate host acceptance steps (§13).
