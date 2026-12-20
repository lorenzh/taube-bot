# Architecture

> **Status:** the repository holds the workspace skeleton: `apps/web` (an app shell that checks the server) and `apps/server` (Hono with `GET /api/health`). Everything else on this page is the planned design. Sections say which parts exist.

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

## Sub-agents

An agent starts sub-agents itself with the Taube CLI in its own container. The server has no dispatch of its own for them. It reads which sub-agents run and shows them in two lists, running and finished, each with a title and the last event. Details open a read-only chat.

## Vault

1. An agent sees and uses only entries assigned to it. Entries it creates are assigned to it.
2. Only the user sets secret fields, in the app. No agent can set them.
3. Nobody can read a secret field back, not even the user. Setting a new value always works.
4. A value reaches only the process that `vault run` starts, as an environment variable or on stdin. The server checks and starts the command.
5. The audit log records creation, changes and every use, including the full command.

There is no proxy that injects secrets into requests.

## Data on the host

All data lives in one host directory, `DATA`. There are no named volumes.

```
DATA/
  db/            SQLite database of the server
  workspaces/<id>/  workspace per agent (instructions, notes, inbox, tasks, setup.sh)
  homes/<id>/    home per agent (~/.taube, ~/.claude, installed tools)
  global/        AGENTS.md and setup.sh for all agents, rendered by the server
  cred/          shared Codex and Grok logins
  backup/        nightly backups, kept 7 days
  trash/         deleted agents, kept 30 days
```

The vault key and the launcher secret live outside `DATA` and outside the backup.

## Repository map

| Path                                                | Status  | Content                                                                 |
| --------------------------------------------------- | ------- | ----------------------------------------------------------------------- |
| `apps/web`                                          | exists  | Angular PWA; today an app shell with a server status line               |
| `apps/web-e2e`                                      | exists  | Playwright E2E, Chrome desktop and Pixel 7                              |
| `apps/server`                                       | exists  | Hono on Bun; `src/app.ts` builds the app, `src/main.ts` serves it       |
| `apps/launcher`                                     | planned | Launcher API with the fixed container template                          |
| `apps/ta`                                           | planned | `ta` CLI and `vault run`, compiled with Bun for Linux on ARM64          |
| `libs/<domain>/contracts`                           | planned | Zod schemas and types of a domain, shared by app, server and `ta`       |
| `libs/<domain>/server-api`                          | planned | Hono routes: validate, call, answer                                     |
| `libs/<domain>/server-domain`                       | planned | Domain logic, without HTTP or SQL                                       |
| `libs/<domain>/server-data`                         | planned | Drizzle schema and repositories                                         |
| `libs/<domain>/web-data-access`                     | planned | NgRx Signal Store and API client                                        |
| `libs/<domain>/web-feature`                         | planned | Smart components and routes                                             |
| `libs/<domain>/web-ui`                              | planned | Dumb components                                                         |
| `libs/<domain>/util`                                | planned | Pure helpers and constants                                              |
| `libs/platform/{db,taube,launcher-client,realtime}` | planned | DB client and migrations, Taube calls, launcher client, WebSocket       |
| `libs/shared/{contracts,util,ui,i18n}`              | planned | Domain-free types, helpers (format functions), base UI, Transloco setup |
| `migrations/`                                       | planned | Drizzle migrations as SQL, checked in                                   |
| `images/{server,launcher,agent}`                    | planned | Dockerfiles; the agent image is built on the host, never pulled         |

Domains: `auth`, `agents`, `chat`, `subagents`, `routines`, `vault`, `audit`, `search`, `push`, `settings`, `backup`, `logins`, `launcher`. A domain gets only the libraries it needs.

### Dependency rules

`@nx/enforce-module-boundaries` checks these rules through project tags.

- Today: `scope:web` imports `scope:web` and `scope:shared`; `scope:server` imports `scope:server` and `scope:shared`; `scope:shared` imports only `scope:shared`.
- Planned, inside a domain, only downwards: `server-api` → `server-domain` → `server-data`; `web-feature` → `web-ui`, `web-data-access`. `web-ui` imports neither a store nor an API client. Everything may use `contracts` and `util`.
- Planned, between domains: only through `contracts` or the public `index.ts` of a `server-domain`, and only along this table. Cycles are forbidden.

| Domain      | May depend on       |
| ----------- | ------------------- |
| `chat`      | `agents`            |
| `subagents` | `agents`, `chat`    |
| `routines`  | `agents`, `chat`    |
| `vault`     | `audit`             |
| `search`    | `chat`, `subagents` |

Add a row here in the same change that adds a dependency.
