# Architecture

> **Status:** the repository holds the workspace skeleton: `apps/web` (an app shell with top bar, placeholder routes and the design setting), `apps/server` (Hono with `GET /api/health`, migrates the database at start), `libs/shared/contracts`, `libs/shared/util`, `libs/shared/ui` with the Spartan helm components in `libs/shared/helm`, `libs/settings/web-data-access` (design of this device), `libs/platform/server-kit`, `libs/platform/db` (Drizzle on `bun:sqlite`, migration runner), the agents domain (`libs/agents/*`, `/api/agents`), `migrations/` and the import rules in `tools/workspace-rules`. Everything else on this page is the planned design. Sections say which parts exist.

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

- The ID is a slug of the name the agent got at creation (`Jörg Müller` → `joerg-mueller`), with `-2`, `-3`, … when it is taken, cut to at most 63 characters (suffix included) because the launcher names the container `agent-<id>`. It never changes; a rename changes only the display name. `taube` is reserved for the built-in agent, which the server creates at every start when it is missing and lists first.
- A new agent works as `orchestrator`. Model and effort are optional per agent and cleared when the backend changes; the idle time override is 5 to 120 min or unset. Memory per container is a server setting, not an agent field.
- The backend cannot change while a turn runs; the domain asks the port `isTurnRunning`, which the container control answers.
- Creating an agent creates `workspaces/<id>/` with `notes/`, `inbox/`, `tasks/` and the link `CLAUDE.md` → `AGENTS.md`, and `homes/<id>/`. It also writes the agent's first `setup.sh`. The server renders `AGENTS.md` before each start; `setup.sh` it never renders (see below).
- Deleting runs the hooks other domains register with `onDelete` (container, routines, token, vault), then moves workspace and home to `trash/<id>-<UTC time>/workspace` and `…/home` and removes the record. Taube cannot be deleted.

### Instructions and setup (exists)

`libs/agents/server-domain` renders the instruction files and decides which setup scripts run (spec §3.4, §9.2, §9.3). Container control calls it before each start.

- `renderGlobalInstructions` builds `DATA/global/AGENTS.md`: the fixed system rules between `<!-- taube-bot:system-rules:begin -->` and `…:end -->`, with the line `Time zone: <zone>`, the available sub-agent targets (backend, models, efforts of the last probe) and the sub-agent profiles when there are any; below it the global instruction. The rendered rules and the global instruction may take 16 KB each (UTF-8 bytes); more is `agents.system-rules-too-large` or `agents.global-instruction-too-large`. The files are in English; the spec's German header `Assistant: Hauptagent` is `MAIN_AGENT_HEADER` (`Taube-Bot: main agent`) and the title line of a sub-agent task is `Title:` (`SUBAGENT_TITLE_PREFIX`), both in `@taube-bot/agents/contracts`.
- `renderWorkspaceInstructions` builds `/workspace/AGENTS.md`: for `orchestrator` the orchestrator rules (spec §9.5) between `<!-- taube-bot:working-mode:begin -->` and `…:end -->`, then the agent's instruction unchanged; for `self` only the instruction. The server renders the whole file from the database, so an agent's own edits are gone at the next start (spec §9.3).
- `createInstructionFiles` writes `AGENTS.md` and `setup.sh` into `DATA/global` and `AGENTS.md` into the workspace. Agents own their workspace and may put a link at a file's name, so each file is written as a new file (`O_EXCL | O_NOFOLLOW`) and renamed over the old entry: the link is replaced, never written through. A folder at that name fails the write with `agents.file-write-failed`.
- `/workspace/setup.sh` is the only copy of the agent's setup script (spec §3.4): the agent may change it, so the database has no copy and no start rewrites it. Creating an agent writes the first file, and `setupScript` in `PATCH /api/agents/:id` replaces it the same way as above (at most 16 KB through the API). Reading an agent returns the file's content without following a link (`O_NOFOLLOW`, `O_NONBLOCK` for a pipe) and `setupScriptState`: `ok`, `not-a-file` (a link, folder, pipe or socket; shown as empty) or `too-large` (the agent made it larger than 16 KB; shown as empty).
- `openSetupRuns` runs the global script, then the agent's, through the `SetupRunner` port (the launcher's `exec`, implemented by container control). A script runs when the hash of script, image ID and container ID differs from the one in `agent_setup_hashes`, which is saved only after exit 0. The agent script's part is the SHA-256 of the file as it is at the start, of any size; for anything but a regular file it is a fixed marker, so a switch to a link still runs the script once, and the server never reads through the link. One script runs at a time on the host; after 15 min on the injected clock the run aborts with `agents.setup-timed-out` and the next one starts.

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
  db/            SQLite database of the server (taube-bot.sqlite)
  workspaces/<id>/  workspace per agent (instructions, notes, inbox, tasks, setup.sh)
  homes/<id>/    home per agent (~/.taube, ~/.claude, installed tools)
  global/        AGENTS.md and setup.sh for all agents, rendered by the server
  cred/          shared Codex and Grok logins
  backup/        nightly backups, kept 7 days; pre-migration-<UTC time>.sqlite before each migration
  trash/         deleted agents, kept 30 days
```

The vault key and the launcher secret live outside `DATA` and outside the backup.

## Repository map

Every Nx project has a row here with its path, status `exists` and its tags; the architecture test in `tools/workspace-rules` fails otherwise. Status values: `exists` is an Nx project in the repository, `folder` a plain folder in the repository that is no Nx project (the test checks that it exists), `planned` a part of the design that is not built yet. The tag scheme is explained in [Conventions](conventions.md#structure).

| Path                                             | Status  | Tags                                                    | Content                                                                                                                     |
| ------------------------------------------------ | ------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`                                       | exists  | `scope:web` `type:app` `platform:web`                   | Angular PWA; top bar and placeholder routes `/`, `/agents/:id`, `/settings`                                                 |
| `apps/web-e2e`                                   | exists  | `scope:web` `type:e2e` `platform:server`                | Playwright E2E, Chrome desktop and Pixel 7; the tests run on Bun                                                            |
| `apps/server`                                    | exists  | `scope:server` `type:app` `platform:server`             | Hono on Bun; `src/app.ts` builds the app API, `src/agent-app.ts` the agent API, `src/main.ts` serves both                   |
| `apps/launcher`                                  | planned | `scope:launcher` `type:app` `platform:server`           | Launcher API with the fixed container template                                                                              |
| `apps/ta`                                        | planned | `scope:ta` `type:app` `platform:server`                 | `ta` CLI and `vault run`, compiled with Bun for Linux on ARM64                                                              |
| `tools/workspace-rules`                          | exists  | `scope:tools` `type:tool` `platform:server`             | Tag scheme and import rules for ESLint, their tests, architecture test                                                      |
| `libs/<domain>/contracts`                        | planned | `scope:<domain>` `type:contracts` `platform:shared`     | Zod schemas, types and error catalog of a domain (app, server, `ta`)                                                        |
| `libs/<domain>/server-api`                       | planned | `scope:<domain>` `type:server-api` `platform:server`    | Hono routes: validate, call, answer                                                                                         |
| `libs/<domain>/server-domain`                    | planned | `scope:<domain>` `type:server-domain` `platform:server` | Domain logic, without HTTP or SQL; its `index.ts` is the domain's API                                                       |
| `libs/<domain>/server-data`                      | planned | `scope:<domain>` `type:server-data` `platform:server`   | Drizzle schema and repositories                                                                                             |
| `libs/<domain>/web-data-access`                  | planned | `scope:<domain>` `type:web-data-access` `platform:web`  | NgRx Signal Store and API client                                                                                            |
| `libs/settings/web-data-access`                  | exists  | `scope:settings` `type:web-data-access` `platform:web`  | Design of this device (`ThemeStore`); the other device settings follow                                                      |
| `libs/<domain>/web-feature`                      | planned | `scope:<domain>` `type:web-feature` `platform:web`      | Smart components and routes                                                                                                 |
| `libs/<domain>/web-ui`                           | planned | `scope:<domain>` `type:web-ui` `platform:web`           | Dumb components                                                                                                             |
| `libs/<domain>/util`                             | planned | `scope:<domain>` `type:util` `platform:<side>`          | Pure helpers and constants                                                                                                  |
| `libs/agents/contracts`                          | exists  | `scope:agents` `type:contracts` `platform:shared`       | Agent schemas (backend, working mode, idle time 5–120 min, instruction ≤ 16 KB), error codes                                |
| `libs/agents/server-api`                         | exists  | `scope:agents` `type:server-api` `platform:server`      | `/api/agents` routes behind an injected guard                                                                               |
| `libs/agents/server-domain`                      | exists  | `scope:agents` `type:server-domain` `platform:server`   | ID slugs, create, change, delete to the trash, built-in agent Taube, agent folders in `DATA`, instruction files, setup runs |
| `libs/agents/server-data`                        | exists  | `scope:agents` `type:server-data` `platform:server`     | Tables `agents` and `agent_setup_hashes` and their repositories                                                             |
| `libs/platform/server-kit`                       | exists  | `scope:platform` `type:platform` `platform:server`      | Server config from the environment, JSON-line logger, injectable clock, subnet guard for the agent API                      |
| `libs/platform/db`                               | exists  | `scope:platform` `type:platform` `platform:server`      | Drizzle on `bun:sqlite`, migration runner with pre-migration backup                                                         |
| `libs/platform/{taube,launcher-client,realtime}` | planned | `scope:platform` `type:platform` `platform:<side>`      | Taube calls, launcher client, WebSocket                                                                                     |
| `libs/shared/contracts`                          | exists  | `scope:shared` `type:contracts` `platform:shared`       | Branded IDs, result type, errors, input parsing, format settings                                                            |
| `libs/shared/util`                               | exists  | `scope:shared` `type:util` `platform:shared`            | Domain-free helpers: `assertNever`, format functions                                                                        |
| `libs/shared/ui`                                 | exists  | `scope:shared` `type:web-ui` `platform:web`             | Base UI components: `SelectRow` (choice from fixed values, E75)                                                             |
| `libs/shared/helm`                               | exists  | `scope:shared` `type:web-ui` `platform:web`             | Spartan helm components (Nx project `ui-helm`), generated by the Spartan CLI                                                |
| `libs/shared/i18n`                               | planned | `scope:shared` `type:util` `platform:web`               | Transloco setup                                                                                                             |
| `migrations/`                                    | folder  | –                                                       | Drizzle migrations as SQL, checked in                                                                                       |
| `images/{server,launcher,agent}`                 | planned | –                                                       | Dockerfiles; the agent image is built on the host, never pulled                                                             |

Domains: `auth`, `agents`, `chat`, `subagents`, `routines`, `vault`, `audit`, `search`, `push`, `settings`, `backup`, `logins`, `launcher`. A domain gets only the libraries it needs.

### Dependency rules

`bun run check` enforces these rules: `@nx/enforce-module-boundaries` with the constraints built from `tools/workspace-rules/src/tag-scheme.mjs`, and the rule `taube-bot/domain-public-api` for imports between domains.

- Web and server: `platform:web` imports `platform:web` and `platform:shared`; `platform:server` imports `platform:server` and `platform:shared`; `platform:shared` imports only `platform:shared`.
- Inside a domain, only downwards: `server-api` → `server-domain` → `server-data`; `web-feature` → `web-ui`, `web-data-access`. `web-ui` imports neither a store nor an API client. Every type may use `contracts` and `util`; all but `contracts`, `util` and `web-ui` may use `libs/platform`.
- Between domains: only through `contracts` or the public `index.ts` of a `server-domain`, and only along this table. `libs/shared` and `libs/platform` are open to every domain. Cycles are forbidden.
- Apps, E2E and tools (`type:app`, `type:e2e`, `type:tool`) may import every library they wire, within their platform.

| Domain      | May depend on       |
| ----------- | ------------------- |
| `chat`      | `agents`            |
| `subagents` | `agents`, `chat`    |
| `routines`  | `agents`, `chat`    |
| `vault`     | `audit`             |
| `search`    | `chat`, `subagents` |

Add a row here and in `DOMAIN_DEPENDENCIES` of `tools/workspace-rules/src/tag-scheme.mjs` in the same change; the architecture test fails when they differ.
