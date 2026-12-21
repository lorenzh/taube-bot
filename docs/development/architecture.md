# Architecture

> **Status:** the repository holds the workspace skeleton: `apps/web` (an app shell with top bar, placeholder routes and the design setting), `apps/server` (Hono with `GET /api/health` and passkey auth under `/api/auth`, migrates the database at start), `libs/auth/*` (Better Auth with passkeys), `libs/shared/contracts`, `libs/shared/util`, `libs/shared/ui` with the Spartan helm components in `libs/shared/helm`, `libs/settings/web-data-access` (design of this device), `libs/platform/server-kit`, `libs/platform/db` (Drizzle on `bun:sqlite`, migration runner), the agents domain (`libs/agents/*`, `/api/agents`), `apps/launcher` with `libs/launcher/*` and `libs/platform/launcher-contracts` (the launcher API on a fake-tested Docker client), the container state machine (`libs/runtime/*`, pure logic without Docker or database), `migrations/` and the import rules in `tools/workspace-rules`. Everything else on this page is the planned design. Sections say which parts exist.

## Overview

Taube Bot runs on one Linux host with Docker. The user talks to long-lived agents from a PWA. Each agent is a coding agent (Claude, Codex or Grok) driven through the Taube CLI and has its own container and workspace. An agent can start sub-agents with Taube inside its own container.

```mermaid
flowchart LR
  phone[PWA on Chrome] -->|HTTPS| nginx
  subgraph edge [network edge]
    nginx
  end
  nginx -->|:8080 app API, /ws| server
  subgraph control [network control, internal]
    launcher
  end
  server -->|:9000 launcher API| launcher
  launcher -->|docker.sock| docker[(Docker)]
  subgraph agents [network agents]
    agentA[agent container]
    login[login container]
  end
  agentA -->|:8081 agent API via ta| server
  docker -. creates .-> agentA
  docker -. creates .-> login
```

## Services

| Service           | Task                                                                                                            | Networks                    | Docker access |
| ----------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------- | ------------- |
| `nginx`           | TLS, the only published port; forwards `/`, `/api` and `/ws` to the server's app port. Runs outside this repo.  | `edge`                      | no            |
| `server`          | Hono on Bun: auth, agents, chat, queue, routines, agent API, vault, audit, push, search, backend logins, backup | `edge`, `agents`, `control` | no            |
| `launcher`        | The only service with `/var/run/docker.sock`; creates agent and login containers from a fixed template          | `control`                   | yes           |
| `agent-<id>`      | One container per agent, started on demand: Taube CLI, Claude Code, Codex, Grok, `ta`, `vault run`              | `agents`                    | no            |
| `login-<backend>` | Short-lived container for one backend login                                                                     | `agents`                    | no            |

Ports and networks:

- `edge`: nginx to the server's app port 8080.
- `control`: server to launcher on port 9000; `internal: true`, so it has no route out.
- `agents`: agent containers to the server's agent port 8081. Agents keep internet access.

Rules:

- The server has no Docker socket and no Docker client. It controls containers only through the launcher API.
- The launcher API has no fields for image, binds, ports, capabilities or `privileged`. A role (`taube`, `agent`, `login-<backend>`) picks one of the fixed mount sets. Every request carries a shared secret.
- Agents reach the server only through the agent API, with a token that is new on every container start. Their tool is the `ta` CLI, not MCP.
- Agents are root in their own container. That is safe only because the launcher alone creates containers, and only from its template.

## Agents and rights

The agent named **Taube** always exists and cannot be deleted. It orchestrates the others and sees every workspace read-only under `/agents`. Every other agent sees only its own workspace.

| Resource                       | User (app)                | Server                        | Agent "Taube"                 | Other agent               |
| ------------------------------ | ------------------------- | ----------------------------- | ----------------------------- | ------------------------- |
| Own workspace                  | instructions, attachments | rw                            | rw                            | rw                        |
| Other workspaces               | –                         | rw                            | r (`/agents`)                 | –                         |
| Global `AGENTS.md`, `setup.sh` | rw (settings)             | rw (renders from DB)          | r; changes only as a proposal | r                         |
| Vault metadata                 | rw                        | rw                            | assigned entries via `ta`     | assigned entries via `ta` |
| Vault secret values            | set only, never read      | decrypts only for `vault run` | only inside `vault run`       | only inside `vault run`   |
| Audit and security log         | r                         | append only                   | –                             | –                         |
| Docker                         | –                         | – (launcher API only)         | –                             | –                         |

Sub-agents run in their main agent's container and share its column: same workspace, home, logins, token and vault assignments.

### Agent records (exists)

`libs/agents` keeps the agent records (spec §9.1); `/api/agents` lists, reads, creates, changes and deletes them.

- The ID is a slug of the name the agent got at creation (`Jörg Müller` → `joerg-mueller`), with `-2`, `-3`, … when it is taken. It never changes; a rename changes only the display name. `taube` is reserved for the built-in agent, which the server creates at every start when it is missing and lists first.
- A new agent works as `orchestrator`. Model and effort are optional per agent and cleared when the backend changes; the idle time override is 5 to 120 min or unset. Memory per container is a server setting, not an agent field.
- The backend cannot change while a turn runs; the domain asks the port `isTurnRunning`, which the container control answers.
- Creating an agent creates `workspaces/<id>/` with `notes/`, `inbox/`, `tasks/` and the link `CLAUDE.md` → `AGENTS.md`, and `homes/<id>/`. `AGENTS.md` and `setup.sh` are rendered before each start.
- Deleting runs the hooks other domains register with `onDelete` (container, routines, token, vault), then moves workspace and home to `trash/<id>-<UTC time>/workspace` and `…/home` and removes the record. Taube cannot be deleted.

## Container lifecycle

```mermaid
stateDiagram-v2
  [*] --> stopped
  stopped --> starting: message or routine queued
  starting --> ready: setup done, queue empty
  starting --> working: setup done, queue not empty
  starting --> error: start failed
  ready --> working: queue entry
  working --> ready: turn ends, queue empty
  working --> working: turn ends, next entry
  ready --> stopped: idle time reached, nothing running
  ready --> error: container died
  working --> error: container died or out of memory
  error --> starting: retry or new message
```

- Idle time: default 20 min, range 5 to 120 min. A stop happens only from `ready`, under the agent's mutex, and never while a sub-agent or `vault run` is active.
- Turn time limit and sub-agent time limit: 2 h each by default.
- Containers are disposable. The launcher recreates one when the image, the Claude token, the limits or the template change. All data lives on the host.
- Resources: memory per agent container is a setting (default 3 GB, 1.5 GB up to the budget in 0.5 GB steps). Agent budget = host RAM − 2 GB. Settings only save when `maxRunning` × memory per container fits the budget. When `maxRunning` is reached, the server stops the container that has been idle longest.

### State machine (exists)

`libs/runtime` holds the state machine as pure logic; the container control (planned) wires it to the queue, the launcher and the database.

- `transition(status, event)` in `@taube-bot/runtime/server-domain` returns the next status and the effects as data (`requestSlot`, `startContainer`, `stopContainer`, `runNextTurn`, `abortRunningTurn`, `abortSubagents`, `stopSubagent`, `discardEntry`, `discardWaitingSubagentEntries`, `scheduleRetry`, `cancelRetry`, `notifyPush`, `resetIdle`). The spec's states `gestoppt`, `startet`, `bereit`, `arbeitet`, `fehler` are `stopped`, `starting`, `ready`, `working`, `error`. An event that does not apply in a state, such as the exit event of a container the server stopped, changes nothing.
- Every start gets a start ID with its slot. `startContainer` carries it, and the events of that start (`startProgressed`, `setupDone`, `startFailed`, `containerExited`) must carry it too; events with another ID are ignored, so the late `die` of a container stopped just before a restart does not fail the new start. The container control decides which start a launcher event belongs to. The supervisor counts start IDs in memory only: the container control must store the last ID (in the database or as a container label), and the restart path (§2.4) passes it back through `restore`, so a new start never repeats the ID of a container that still runs.
- The queue is an input: events carry the kind of the new entry or of the next waiting one (`message`, `routine`, `subagent`). A `subagent` entry never starts a container; one that falls due while the container is not `ready` or `working` is discarded. When a container fails during a turn, waiting `subagent` entries are discarded too.
- `ready` and `working` keep the running or queued sub-agents (by Taube session ID, so a snapshot after a restart counts once) and the number of running `vault run` calls, which never drops below zero. Every start, end and new message is activity and resets the idle timer; the idle stop happens only from `ready` with neither.
- A start error stops the container and retries after 30 s and after 2 min; the third failure sends a push and waits in `error`. A new `message` or `routine` entry or "Erneut versuchen" starts again with fresh retries. A runtime error (container exited, out of memory) aborts the turn and the sub-agents and never retries by itself.
- `createContainerSupervisor` keeps the status of every agent, runs the idle and retry timers on the injected `Clock` and hands out the `maxRunning` slots. A start first waits in the sub-phase `waiting-for-slot`; only a waiting start takes a slot. With all slots taken it stops the `ready` agent idle longest that has no sub-agent and no `vault run`; an agent whose last activity is unknown goes last. If there is none, the start waits until a slot frees or an agent becomes idle. Waiting starts get slots in the order they asked. The stop that makes room is reported right before the start that needs it.
- `reevaluate()` after a settings change applies a lowered idle time at once and lets waiting starts use a raised `maxRunning`. `restore(agentId, status, lastActivityAt)` only records the stored state after a server restart; a running container without a stored activity counts as active from now. Once every agent is restored, `reevaluate()` runs the idle check from the stored activity and hands out slots (§2.4). `forget(agentId)` drops a deleted agent with its timers and its place in the slot queue; it emits no `stopContainer`, so the container control stops the container itself.
- `createAgentMutex` serializes the lifecycle operations of one agent; a caller may give up waiting after a timeout on the injected clock. It is not reentrant, and a task that never settles blocks the agent's later tasks.
- `RuntimeSettings` validates idle time (5–120 min), `maxRunning` and memory per container (1.5 GiB and up in 0.5 GiB steps, in MiB). `checkMemoryBudget` and `largestMemoryPerContainerMib` (in `contracts`, so the app can show the largest value) take Docker's `MemTotal`, round it up to whole GiB and keep 2 GiB for the system: an 8 GB host has a budget of 6 GiB. Numbers that are not whole and positive give `runtime.invalid-memory-input`.

Choices where the spec leaves room:

- The automatic retry delays (30 s, 2 min) count from each failure, not from the first start.
- After "Stopp" or the turn time limit, waiting entries stay and run next; the table's "bereit" holds when the queue is empty.
- A running `vault run` blocks eviction like a sub-agent; the spec names only sub-agents.
- A waiting start may evict an agent right after its turn ends, as soon as it is `ready` without sub-agents or `vault run`, instead of waiting for its idle time.
- A sub-agent that reaches its time limit stops counting as activity at once, before its stop is confirmed (§9.5: a failed stop no longer counts either).
- `vault run` start and end count in `working` as well as `ready`, because sub-agents can call it during a turn.
- A restored `error` with a scheduled automatic retry does not schedule it again; the next entry or "Erneut versuchen" starts the container.

## Launcher

Exists: `apps/launcher` with the libraries `libs/launcher/{server-data,server-domain,server-api}` and the API schemas in `libs/platform/launcher-contracts`, which the launcher and the server's launcher client share. The server does not call it yet; the launcher client and the compose files follow. The server imports only `launcher-contracts`; the import rules keep the Docker client in `libs/launcher/server-data` out of it (spec §1.1).

- API on port 9000 in the network `control`. Every request carries `Authorization: Bearer <launcher.secret>`; the launcher reads the secret from `TAUBE_BOT_SECRETS/launcher.secret` at start and compares in constant time. The secret has at least 32 characters, and a request body at most 1 MiB (`413` otherwise).
- Operations, each a route in `LAUNCHER_ROUTES` of `@taube-bot/platform/launcher-contracts`: `host` (Docker's `MemTotal`, the agent budget, CPUs), `status` (every `agent-*` and `login-*` container), `events` (`create`, `start`, `die`, `oom` as JSON lines), `ensure`, `recreate`, `start`, `stop`, `remove`, `exec` (frames `started`, `output`, `exit` as JSON lines), `input` (more stdin for an exec with a TTY) and `kill`.
- Request bodies are strict Zod objects: a field such as `image`, `binds`, `ports`, `capabilities` or `privileged` makes the request invalid. Only names `agent-<slug>` and `login-codex|grok|claude` are accepted; the role must fit the name (`taube` only for `agent-taube`).
- The template is fixed in `libs/launcher/server-domain/src/template`: image `taube-bot/agent:current` (local, never pulled), mounts per role from the table below, tmpfs at `/run/taube-bot`, network `agents`, memory equal to swap, `--init`, not privileged, no added capabilities, `no-new-privileges`, at most 1024 processes, `TZ`, `CLAUDE_CODE_OAUTH_TOKEN` when given and `TAUBE_BOT_AGENT_ID` in agent containers. Login containers run `sleep infinity`; the login command runs through `exec`.
- Agent budget = host RAM − 2 GiB, where host RAM is Docker's `MemTotal` rounded up to the next whole GiB: an 8 GB host reports about 7.6 GiB, which counts as 8 GiB and gives a budget of 6 GiB, enough for the default 2 × 3 GiB.
- Limits are clamped: memory of an agent container to the agent budget, of a login container to 1 GiB, CPUs to 4 and the host's count. Less than 0.1 CPU is invalid, because Docker reads `NanoCpus` 0 as no limit. `start` refuses an agent container whose memory and that of the running agent containers exceed the budget; login containers do not count.
- `ensure` stores a hash of the image ID and the create body as label `taube-bot.config-hash`. It creates a missing container, recreates a stopped one whose hash differs, refuses a running outdated one (`launcher.container-running`) and leaves the rest. `recreate` always replaces.
- `ensure`, `recreate`, `start`, `stop` and `remove` of one container run one after another; operations on different containers run side by side.
- Every container the launcher creates carries the label `taube-bot.role`. `ensure`, `start`, `stop`, `remove`, `exec` and `kill` refuse a container whose label is missing or does not fit its name (`launcher.forbidden-container`), so the launcher never touches a container it did not create.
- `exec` and `kill` reach only `agent-*` and `login-*` containers. Every exec gets `TAUBE_BOT_EXEC_ID=<container>.<uuid>` in its environment; `kill` runs a short script in the same container that signals every process with that ID, children included. The exec ID names the container, so `kill` needs no launcher state. `kill` is best effort: a hostile process in the container can clear its environment and so escape it; stopping the container ends it for sure.
- Exec output waits in a queue of at most 8 MiB. When the caller does not read it in time, the exec ends with the frame `error` `launcher.exec-output-overflow` and the launcher closes the connection to Docker. After the output ends, the launcher asks Docker for the exit code a few times with a short backoff before it gives up with `error` `launcher.docker-failed`. Docker must answer an exec start within 10 s.
- The launcher logs method, path and status of requests and the names of containers, never a request body, environment values or stdin.

| Host path (`DATA/…`) | Target           | `taube` | `agent` | `login-codex` | `login-grok` | `login-claude` |
| -------------------- | ---------------- | ------- | ------- | ------------- | ------------ | -------------- |
| `workspaces/<id>`    | `/workspace`     | rw      | rw      | –             | –            | –              |
| `workspaces`         | `/agents`        | ro      | –       | –             | –            | –              |
| `homes/<id>`         | `/root`          | rw      | rw      | –             | –            | –              |
| `global`             | `/root/.agents`  | ro      | ro      | –             | –            | –              |
| `cred/codex`         | `/root/.codex`   | rw      | rw      | rw            | –            | –              |
| `cred/grok`          | `/root/.grok`    | rw      | rw      | –             | rw           | –              |
| tmpfs                | `/run/taube-bot` | rw      | rw      | –             | –            | –              |

Bind sources are host paths: `TAUBE_BOT_DATA` of the launcher names `DATA` on the host, and the directories must exist before `ensure`, because Docker does not create bind sources given as mounts. The server creates `workspaces/<id>` and `homes/<id>` with the agent (see [Agent records](#agent-records-exists)); the launcher refuses a missing one with `launcher.mount-missing` (409).

The server can write below `DATA`, so a compromised server could replace `workspaces/<id>` with a symlink to `/` and have Docker mount the host root. Before `ensure`, `recreate` and `start`, the launcher therefore checks every bind source: each path component below `DATA` must be a real directory, not a symlink, and the resolved path must equal `DATA/<expected path>`. Otherwise it refuses with `launcher.mount-rejected` (403) and logs the container and the code. The launcher sees `DATA` read-only at the same path as on the host, so the paths it checks are the paths Docker mounts (the compose file mounts `DATA:DATA:ro`). The check runs right before Docker mounts; a swap in that short window is not covered.

## Sub-agents

An agent starts sub-agents itself with the Taube CLI in its own container. The server has no dispatch of its own for them. It reads which sub-agents run and shows them in two lists, running and finished, each with a title and the last event. Details open a read-only chat.

## Vault

1. An agent sees and uses only entries assigned to it. Entries it creates are assigned to it.
2. Only the user sets secret fields, in the app. No agent can set them.
3. Nobody can read a secret field back, not even the user. Setting a new value always works.
4. A value reaches only the process that `vault run` starts, as an environment variable or on stdin. The server checks and starts the command.
5. The audit log records creation, changes and every use, including the full command.

There is no proxy that injects secrets into requests.

## Auth

> **Status:** exists (`libs/auth`); the login pages of the app are planned.

One user, passkeys only (spec §11.4), through Better Auth with its passkey plugin. Its tables (`auth_*`) live only in the server's database; no agent reaches them (spec §8.5).

- **First passkey:** while no passkey exists, every server start writes a setup token to the server log. A token is random, valid for 30 minutes and single-use; only its SHA-256 digest is stored, and a new token replaces the old one. Without a session, registration needs a valid token (passed as the plugin's `context`); the ceremony uses it up. Better Auth copies `context` into its challenge row; a hook replaces it with the digest there too, so an abandoned ceremony leaves no plain token in the database. The owner user is created with insert-or-ignore, so two first registrations at once both work. `taube-bot-admin setup-token` issues one for recovery.
- **Ceremonies:** user verification (PIN or biometrics) is required for registration and login, since the passkey is the only factor. Each options request stores a challenge for 5 minutes; storing one first deletes the expired ones and, above 10,000 open challenges, the oldest. The rate limit keeps one client far below that cap; a flood from 100 or more clients (each at the limit of 20 per minute for the 5 minutes a challenge lives) can still evict a real login challenge, and that login then has to start again. This is accepted.
- **More passkeys:** only from a signed-in session. The last passkey cannot be removed. Removing a passkey ends the sessions it signed in: each session stores the credential ID of its passkey; after a registration that is the credential Better Auth verified and stored, never the ID the client sent.
- **Sessions:** cookies `Secure` (plain HTTP only for `http://localhost` outside production), `HttpOnly`, `SameSite=Strict`; sliding, ending after 30 days without use. Own routes list the devices and sign out one or all.
- **Requests:** every state-changing request under `/api` must carry `Origin: PUBLIC_ORIGIN`. The client address comes from `X-Forwarded-For` only when the peer is in `EDGE_SUBNET`; it keys the rate limit of the passkey ceremonies (20 per minute; an IPv6 client counts by its /64 network) and goes into the security log. Every response under `/api/auth` carries `Cache-Control: no-store`. The rpID is the host of `PUBLIC_ORIGIN`; changing the domain makes every passkey invalid (L7).
- **Security log:** login, failed login, failed registration, passkey added or removed, setup token issued. Separate from the audit (spec §6). It keeps 90 days and at most 10,000 rows; each new entry deletes older ones, oldest first. 90 days cover a quarter of looking back after a suspected break-in; the row cap bounds what anonymous failed attempts can write.
- **Auth secret:** the key that signs the session cookies (`auth_secret`) is generated at first start and lives in the database. Whoever has a copy of the database, a backup included, can forge session cookies: backups must be kept as secret as the database itself.

## Data on the host

All data lives in one host directory, `DATA`. There are no named volumes.

```
DATA/
  db/            SQLite database of the server (taube-bot.sqlite)
  workspaces/<id>/  workspace per agent (instructions, notes, inbox, tasks, setup.sh)
  homes/<id>/    home per agent (~/.taube, ~/.claude, installed tools)
  global/        AGENTS.md and setup.sh for all agents, rendered by the server
  cred/          shared Codex and Grok logins
  backup/        nightly backups, kept 7 days; pre-migration-<UTC time>.sqlite before each migration
  trash/         deleted agents, kept 30 days
```

The vault key and the launcher secret live outside `DATA` and outside the backup. The auth secret does not (see Auth), so a backup is as secret as the database.

## Repository map

Every Nx project has a row here with its path, status `exists` and its tags; the architecture test in `tools/workspace-rules` fails otherwise. Status values: `exists` is an Nx project in the repository, `folder` a plain folder in the repository that is no Nx project (the test checks that it exists), `planned` a part of the design that is not built yet. The tag scheme is explained in [Conventions](conventions.md#structure).

| Path                                             | Status  | Tags                                                    | Content                                                                                                   |
| ------------------------------------------------ | ------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `apps/web`                                       | exists  | `scope:web` `type:app` `platform:web`                   | Angular PWA; top bar and placeholder routes `/`, `/agents/:id`, `/settings`                               |
| `apps/web-e2e`                                   | exists  | `scope:web` `type:e2e` `platform:server`                | Playwright E2E, Chrome desktop and Pixel 7; the tests run on Bun                                          |
| `apps/server`                                    | exists  | `scope:server` `type:app` `platform:server`             | Hono on Bun; `src/app.ts` builds the app API, `src/agent-app.ts` the agent API, `src/main.ts` serves both |
| `apps/launcher`                                  | exists  | `scope:launcher` `type:app` `platform:server`           | Launcher start: config, secret, Docker socket, Bun server on port 9000                                    |
| `apps/ta`                                        | planned | `scope:ta` `type:app` `platform:server`                 | `ta` CLI and `vault run`, compiled with Bun for Linux on ARM64                                            |
| `tools/workspace-rules`                          | exists  | `scope:tools` `type:tool` `platform:server`             | Tag scheme and import rules for ESLint, their tests, architecture test                                    |
| `libs/auth/contracts`                            | exists  | `scope:auth` `type:contracts` `platform:shared`         | Auth error codes, security log events, device and setup status schemas                                    |
| `libs/auth/server-data`                          | exists  | `scope:auth` `type:server-data` `platform:server`       | Better Auth schema (generated by its CLI), security log, setup token, auth secret; repositories           |
| `libs/auth/server-domain`                        | exists  | `scope:auth` `type:server-domain` `platform:server`     | Better Auth with the passkey plugin, setup tokens, security log, devices, passkey removal                 |
| `libs/auth/server-api`                           | exists  | `scope:auth` `type:server-api` `platform:server`        | Routes below `/api/auth`, rate limit of the ceremonies, `requireSession` for other domains                |
| `libs/launcher/server-data`                      | exists  | `scope:launcher` `type:server-data` `platform:server`   | Docker Engine API client over the unix socket, exec hijack, event stream; fake Docker for tests           |
| `libs/launcher/server-domain`                    | exists  | `scope:launcher` `type:server-domain` `platform:server` | Fixed container template, mounts per role, limits and budget, config hash, launcher operations            |
| `libs/launcher/server-api`                       | exists  | `scope:launcher` `type:server-api` `platform:server`    | Hono routes of the launcher API with the shared secret                                                    |
| `libs/<domain>/contracts`                        | planned | `scope:<domain>` `type:contracts` `platform:shared`     | Zod schemas, types and error catalog of a domain (app, server, `ta`)                                      |
| `libs/<domain>/server-api`                       | planned | `scope:<domain>` `type:server-api` `platform:server`    | Hono routes: validate, call, answer                                                                       |
| `libs/<domain>/server-domain`                    | planned | `scope:<domain>` `type:server-domain` `platform:server` | Domain logic, without HTTP or SQL; its `index.ts` is the domain's API                                     |
| `libs/<domain>/server-data`                      | planned | `scope:<domain>` `type:server-data` `platform:server`   | Drizzle schema and repositories                                                                           |
| `libs/<domain>/web-data-access`                  | planned | `scope:<domain>` `type:web-data-access` `platform:web`  | NgRx Signal Store and API client                                                                          |
| `libs/settings/web-data-access`                  | exists  | `scope:settings` `type:web-data-access` `platform:web`  | Design of this device (`ThemeStore`); the other device settings follow                                    |
| `libs/<domain>/web-feature`                      | planned | `scope:<domain>` `type:web-feature` `platform:web`      | Smart components and routes                                                                               |
| `libs/<domain>/web-ui`                           | planned | `scope:<domain>` `type:web-ui` `platform:web`           | Dumb components                                                                                           |
| `libs/<domain>/util`                             | planned | `scope:<domain>` `type:util` `platform:<side>`          | Pure helpers and constants                                                                                |
| `libs/agents/contracts`                          | exists  | `scope:agents` `type:contracts` `platform:shared`       | Agent schemas (backend, working mode, idle time 5–120 min, instruction ≤ 16 KB), error codes              |
| `libs/agents/server-api`                         | exists  | `scope:agents` `type:server-api` `platform:server`      | `/api/agents` routes behind an injected guard (the server passes `requireSession`)                        |
| `libs/agents/server-domain`                      | exists  | `scope:agents` `type:server-domain` `platform:server`   | ID slugs, create, change, delete to the trash, built-in agent Taube, agent folders in `DATA`              |
| `libs/agents/server-data`                        | exists  | `scope:agents` `type:server-data` `platform:server`     | Table `agents` and its repository                                                                         |
| `libs/runtime/contracts`                         | exists  | `scope:runtime` `type:contracts` `platform:shared`      | Container states, events, effects, runtime settings, memory budget check, error codes                     |
| `libs/runtime/server-domain`                     | exists  | `scope:runtime` `type:server-domain` `platform:server`  | State machine, idle timer, start retries, slots with eviction, mutex per agent                            |
| `libs/platform/server-kit`                       | exists  | `scope:platform` `type:platform` `platform:server`      | Server config, JSON-line logger, injectable clock, subnet guard, origin check, client address, rate limit |
| `libs/platform/db`                               | exists  | `scope:platform` `type:platform` `platform:server`      | Drizzle on `bun:sqlite`, migration runner with pre-migration backup                                       |
| `libs/platform/launcher-contracts`               | exists  | `scope:platform` `type:platform` `platform:shared`      | Launcher API: strict request schemas, frames, events, status, routes, error catalog; launcher and client  |
| `libs/platform/{taube,launcher-client,realtime}` | planned | `scope:platform` `type:platform` `platform:<side>`      | Taube calls, launcher client, WebSocket                                                                   |
| `libs/shared/contracts`                          | exists  | `scope:shared` `type:contracts` `platform:shared`       | Branded IDs, result type, errors, input parsing, format settings                                          |
| `libs/shared/util`                               | exists  | `scope:shared` `type:util` `platform:shared`            | Domain-free helpers: `assertNever`, format functions                                                      |
| `libs/shared/ui`                                 | exists  | `scope:shared` `type:web-ui` `platform:web`             | Base UI components: `SelectRow` (choice from fixed values, E75)                                           |
| `libs/shared/helm`                               | exists  | `scope:shared` `type:web-ui` `platform:web`             | Spartan helm components (Nx project `ui-helm`), generated by the Spartan CLI                              |
| `libs/shared/i18n`                               | planned | `scope:shared` `type:util` `platform:web`               | Transloco setup                                                                                           |
| `migrations/`                                    | folder  | –                                                       | Drizzle migrations as SQL, checked in                                                                     |
| `images/{server,launcher,agent}`                 | planned | –                                                       | Dockerfiles; the agent image is built on the host, never pulled                                           |

Domains: `auth`, `agents`, `chat`, `subagents`, `routines`, `vault`, `audit`, `search`, `push`, `settings`, `backup`, `logins`, `launcher`, `runtime` (container state machine and control). A domain gets only the libraries it needs.

### Dependency rules

`bun run check` enforces these rules: `@nx/enforce-module-boundaries` with the constraints built from `tools/workspace-rules/src/tag-scheme.mjs`, and the rule `taube-bot/domain-public-api` for imports between domains.

- Web and server: `platform:web` imports `platform:web` and `platform:shared`; `platform:server` imports `platform:server` and `platform:shared`; `platform:shared` imports only `platform:shared`.
- Inside a domain, only downwards: `server-api` → `server-domain` → `server-data`; `web-feature` → `web-ui`, `web-data-access`. `web-ui` imports neither a store nor an API client. Every type may use `contracts` and `util`; all but `contracts`, `util` and `web-ui` may use `libs/platform`.
- Between domains: only through `contracts` or the public `index.ts` of a `server-domain`, and only along this table. `libs/shared` and `libs/platform` are open to every domain. Cycles are forbidden.
- Apps, E2E and tools (`type:app`, `type:e2e`, `type:tool`) may import every library they wire, within their platform.
- `libs/launcher/*` holds the Docker client and is private to the launcher: only `apps/launcher` and the launcher libraries import it (`PRIVATE_SCOPES` in `tag-scheme.mjs`). The server and every other app use `libs/platform/launcher-contracts` and the launcher API (spec §1.1).

| Domain      | May depend on       |
| ----------- | ------------------- |
| `chat`      | `agents`            |
| `subagents` | `agents`, `chat`    |
| `routines`  | `agents`, `chat`    |
| `vault`     | `audit`             |
| `search`    | `chat`, `subagents` |

Add a row here and in `DOMAIN_DEPENDENCIES` of `tools/workspace-rules/src/tag-scheme.mjs` in the same change; the architecture test fails when they differ.
