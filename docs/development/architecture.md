# Architecture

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
  subgraph catalog [network catalog]
    skills
  end
  server -->|Unix socket| skills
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
| `skills`          | Isolated public skill search and installation at a fixed Git revision                                           | `catalog`                   | no            |
| `agent-<id>`      | One container per agent, started on demand: Taube CLI, Claude Code, Codex, Grok, `ta`, `vault run`              | `agents`                    | no            |
| `login-<backend>` | Short-lived container for one backend login                                                                     | `agents`                    | no            |

Ports and networks:

- `edge`: nginx to the server's app port 8080.
- `control`: server to launcher on port 9000; `internal: true`, so it has no route out.
- `catalog` gives the installer outbound connectivity. Its API listens only on a Unix socket shared with the server.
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

### Agent records

`libs/agents` keeps the agent records (spec §9.1); `/api/agents` lists, reads, creates, changes and deletes them.

- The ID is a slug of the name the agent got at creation (`Jörg Müller` → `joerg-mueller`), with `-2`, `-3`, … when it is taken, also by a deleted agent (`deleted_agent_ids`: chats, queue entries, vault assignments and the audit keep a deleted agent's ID, so it is never given out again), cut to at most 63 characters (suffix included) because the launcher names the container `agent-<id>`. It never changes; a rename changes only the display name. `taube` is reserved for the built-in agent, which the server creates at every start when it is missing and lists first.
- A new agent works as `orchestrator`. Model and effort are optional per agent and cleared when the backend changes; the idle time override is 5 to 120 min or unset. Memory per container is a server setting, not an agent field.
- The backend cannot change while a turn runs; the domain asks the port `isTurnRunning`, which the container control answers.
- Creating an agent creates `workspaces/<id>/` with `notes/`, `inbox/`, `tasks/` and the link `CLAUDE.md` → `AGENTS.md`, and `homes/<id>/`. It also writes the agent's first `setup.sh`. The server renders `AGENTS.md` before each start; `setup.sh` it never renders (see below).
- Deleting runs the hooks other domains register with `onDelete` (container, routines, token, vault), then moves workspace and home to `trash/<id>-<UTC time>/workspace` and `…/home`, removes the record and keeps its ID in `deleted_agent_ids`. Taube cannot be deleted.

### Instructions and setup

`libs/agents/server-domain` renders the instruction files and decides which setup scripts run (spec §3.4, §9.2, §9.3). Container control calls it before each start.

- `renderGlobalInstructions` builds `DATA/global/AGENTS.md`: the fixed system rules between `<!-- taube-bot:system-rules:begin -->` and `…:end -->`, with the line `Time zone: <zone>`, the available sub-agent targets (backend, models, efforts of the last probe) and the sub-agent profiles when there are any; below it the global instruction. The rendered rules and the global instruction may take 16 KB each (UTF-8 bytes); more is `agents.system-rules-too-large` or `agents.global-instruction-too-large`. The files are in English; the spec's German header `Assistant: Hauptagent` is `MAIN_AGENT_HEADER` (`Taube-Bot: main agent`) and the title line of a sub-agent task is `Title:` (`SUBAGENT_TITLE_PREFIX`), both in `@taube-bot/agents/contracts`.
- `renderWorkspaceInstructions` builds `/workspace/AGENTS.md`: for `orchestrator` the orchestrator rules (spec §9.5) between `<!-- taube-bot:working-mode:begin -->` and `…:end -->`, then the agent's instruction unchanged; for `self` only the instruction. The server renders the whole file from the database, so an agent's own edits are gone at the next start (spec §9.3).
- `createInstructionFiles` writes `AGENTS.md` and `setup.sh` into `DATA/global` and `AGENTS.md` into the workspace. Agents own their workspace and may put a link at a file's name, so each file is written as a new file (`O_EXCL | O_NOFOLLOW`) and renamed over the old entry: the link is replaced, never written through. A folder at that name fails the write with `agents.file-write-failed`.
- `/workspace/setup.sh` is the only copy of the agent's setup script (spec §3.4): the agent may change it, so the database has no copy and no start rewrites it. Creating an agent writes the first file, and `setupScript` in `PATCH /api/agents/:id` replaces it the same way as above (at most 16 KB through the API). Reading an agent returns the file's content without following a link (`O_NOFOLLOW`, `O_NONBLOCK` for a pipe) and `setupScriptState`: `ok`, `not-a-file` (a link, folder, pipe or socket; shown as empty) or `too-large` (the agent made it larger than 16 KB; shown as empty).
- `openSetupRuns` runs the global script, then the agent's, through the `SetupRunner` port (the launcher's `exec`, implemented by container control). A script runs when the hash of script, image ID and container ID differs from the one in `agent_setup_hashes`, which is saved only after exit 0. The agent script's part is the SHA-256 of the file as it is at the start; for anything but a regular file it is a fixed marker, so a switch to a link still runs the script once, and the server never reads through the link. One script runs at a time on the host. After 15 min on the injected clock the run is aborted and the setup fails with `agents.setup-timed-out` once the script has ended, or after 30 s more at the latest; the slot stays taken until the script has ended, so two scripts never run at once. The agent script may be at most 1 MiB: the server checks the size before it reads and reads at most 1 MiB + 1 bytes, and a larger file fails the setup with `agents.setup-script-too-large` without running. The hash is saved only while the agent still exists; one deleted during its setup ends it with `agents.not-found`.
- Known risks: a hanging agent script holds up the setups of all other agents for up to 15 min per start (the spec's one slot), longer if it ignores the abort. A folder the agent puts at `/workspace/setup.sh` cannot be replaced through the API (`agents.file-write-failed`); only the agent can remove it, so it can only block itself.
- Probe results and settings are parsed with `SubagentTarget` and `SubagentProfile` before rendering: model, effort, profile name and purpose are single lines without control characters (model and effort at most 128 characters, name 64, purpose 500).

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

### State machine

`libs/runtime` holds the state machine as pure logic; the container control (see below) wires it to the queue, the launcher and the database.

- `transition(status, event)` in `@taube-bot/runtime/server-domain` returns the next status and the effects as data (`ContainerEffect` in `@taube-bot/runtime/contracts`). The spec's states `gestoppt`, `startet`, `bereit`, `arbeitet`, `fehler` are `stopped`, `starting`, `ready`, `working`, `error`. An event that does not apply in a state, such as the exit event of a container the server stopped, changes nothing.
- Every start gets a start ID with its slot. `startContainer` carries it, and the events of that start (`startProgressed`, `setupDone`, `startFailed`, `containerExited`) must carry it too; events with another ID are ignored, so the late `die` of a container stopped just before a restart does not fail the new start. The container control decides which start a launcher event belongs to. The supervisor counts start IDs in memory only: the container control stores the last ID in `runtime_containers`, and the restart path (§2.4) passes it back through `restore`, so a new start never repeats the ID of a container that still runs.
- The queue is an input: events carry the kind of the new entry or of the next waiting one (`message`, `routine`, `subagent`). A `subagent` entry never starts a container; one that falls due while the container is not `ready` or `working` is discarded. When a container fails during a turn, waiting `subagent` entries are discarded too.
- `ready` and `working` keep the running or queued sub-agents (by Taube session ID, so a snapshot after a restart counts once) and the number of running `vault run` calls, which never drops below zero. Every start, end and new message is activity and resets the idle timer; the idle stop happens only from `ready` with neither.
- A start error stops the container and retries after 30 s and after 2 min; the third failure sends a push and waits in `error`. A new `message` or `routine` entry or "Erneut versuchen" starts again with fresh retries. A runtime error (container exited, out of memory) aborts the turn and the sub-agents and never retries by itself.
- `createContainerSupervisor` keeps the status of every agent, runs the idle and retry timers on the injected `Clock` and hands out the `maxRunning` slots. A start first waits in the sub-phase `waiting-for-slot`; only a waiting start takes a slot. With all slots taken it stops the `ready` agent idle longest that has no sub-agent and no `vault run`; an agent whose last activity is unknown goes last. If there is none, the start waits until a slot frees or an agent becomes idle. Waiting starts get slots in the order they asked. The stop that makes room is reported right before the start that needs it.
- `reevaluate()` after a settings change applies a lowered idle time at once and lets waiting starts use a raised `maxRunning`. `restore(agentId, { status, lastActivityAt, lastStartId })` only records the stored state after a server restart, and keeps new start IDs above `lastStartId`, the start of a container that stopped since; a running container without a stored activity counts as active from now. Once every agent is restored, `reevaluate()` runs the idle check from the stored activity and hands out slots (§2.4). `forget(agentId)` drops a deleted agent with its timers and its place in the slot queue; it emits no `stopContainer`, so the container control stops the container itself.
- `createAgentMutex` serializes the lifecycle operations of one agent; a caller may give up waiting after a timeout on the injected clock. It is not reentrant, and a task that never settles blocks the agent's later tasks.
- `RuntimeSettings` validates idle time (5–120 min), `maxRunning` and memory per container (1.5 GiB and up in 0.5 GiB steps, in MiB). `checkMemoryBudget` and `largestMemoryPerContainerMib` (in `contracts`, so the app can show the largest value) take Docker's `MemTotal`, round it up to whole GiB and keep 2 GiB for the system: an 8 GB host has a budget of 6 GiB. Numbers that are not whole and positive give `runtime.invalid-memory-input`.

Choices where the spec leaves room:

- The automatic retry delays (30 s, 2 min) count from each failure, not from the first start.
- After "Stopp" or the turn time limit, waiting entries stay and run next; the table's "bereit" holds when the queue is empty.
- A running `vault run` blocks eviction like a sub-agent; the spec names only sub-agents.
- A waiting start may evict an agent right after its turn ends, as soon as it is `ready` without sub-agents or `vault run`, instead of waiting for its idle time.
- A sub-agent that reaches its time limit stops counting as activity at once, before its stop is confirmed (§9.5: a failed stop no longer counts either).
- `vault run` start and end count in `working` as well as `ready`, because sub-agents can call it during a turn.
- A restored `error` with a scheduled automatic retry retries at once after the restart reconcile: the time already waited is not stored.

### Container control

`createContainerControl` (`openContainerControl` on the database) in `@taube-bot/runtime/server-domain` runs the supervisor for every agent and carries out its effects (spec §2, §3.3, §8.2). Other domains send their events through `dispatch` (a new queue entry, turn end, "Stopp", sub-agents, `vault run`, "Erneut versuchen"); the effects it does not carry out itself (`runNextTurn`, `abortRunningTurn`, `abortSubagents`, `stopSubagent`, `notifyPush`) go to the port `onEffect`, in effect order. `apps/server/src/runtime.ts` starts it with the launcher client; its delete hook runs after the chat's and before the queue's and the vault's; `runNextTurn` and `abortRunningTurn` go to the chat, the other forwarded effects are only logged until their domains exist. Without the launcher secret (dev mode, E2E) a stub answers instead: every container stays `stopped`, queued turns wait and the chat state reports `containersAvailable: false`. A missing secret file is logged as a warning, one that exists but cannot be read or is too short (`launcher-client.secret-invalid`) as an error. The control reads idle time, `maxRunning` and memory from the server settings (`settings.current()`, see Settings below) and re-evaluates after each saved change (`settings.onChange`); the start values (sessions, token, instructions) are still defaults. The optional port `onStatusChange` gets every stored status change (state, phase, cause); the server forwards it to the chat, which publishes `chat.container`.

- Starts, stops and forwarded effects of one agent run one after another under its mutex; queue changes (`discardEntry`, `discardWaitingSubagentEntries`) happen at once. Every change stores status and last activity in `runtime_containers` (`libs/runtime/server-data`, no foreign key to `agents`).
- A start, step by step, each while the start is still the agent's current one: render and write `DATA/global/AGENTS.md`, `setup.sh` and `/workspace/AGENTS.md`; `ensure` (an outdated container that still runs is stopped first) with role, memory of the settings, 2 CPUs, the server time zone and the Claude token once there is one; `start`; wait for `init-done` in `/run/taube-bot/phases.jsonl` (2 min) and pass the report (shared files for the audit, Taube version) to `onInitReport`; write the token; `taube config set …` (spec §10.2); the setup runs of `libs/agents`; then `setupDone` with the kind of the next due queue entry. A failed step ends the start with its cause: `container` (also a failed file write), `memory` for `launcher.budget-exceeded`, `taube-config`, `setup-global` or `setup-agent` (the script that ran last; an agent script over 1 MiB is `setup-agent`). The optional backend check before setup can fail the start with `login-missing` or `session-mode-missing`.
- Token: a random 32-byte token per start; the database keeps only its SHA-256. The server writes it through `exec` on stdin to `/run/taube-bot/token` (`umask 0377`, so mode 0400, renamed into place). Every stop revokes it before the container stops, at once and not under the mutex; deleting the agent does too. `verifyToken` finds the agent of a token for the agent API by the token's SHA-256 and compares the stored hash in constant time.
- Launcher events name only the container, which keeps its name across starts. A start ID becomes the running one with the container's `start` event, and a stop the server asks for drops it, so the `die` of a container the server stopped, which Docker sends before the next `start`, is never taken for the end of the next start. `oom` ends the start with the cause `memory` (it hits the whole container, spec §8.4); the `die` that follows finds nothing. The event stream is opened again 5 s after it ends, and `status` then reports containers that ended meanwhile, with the cause `container-exited`: `status` does not say whether Docker killed a container for memory.
- A stop is tried 3 times. A container still running after that is stopped before its agent's next start, because starting a running container sends no `start` event. A start waits until the stops of other agents have ended, so the container the state machine evicted for it no longer counts against the launcher's memory budget (spec §8.4).
- `exec` calls always settle: after their time limit or an abort the command gets `kill TERM`, 10 s later `kill KILL`, and 10 s after that the server closes the connection. The `SetupRunner` of `libs/agents` uses this, so `run` settles at most 20 s after its abort and the one setup slot is free again, even for a script that ignores both signals. A start the server ends while its script waits for the slot leaves the queue at once (the start's signal goes to the setup runs). The last 200 lines of a setup script's output stay in memory for the chat (`setupOutput`); a new start clears them, and a start the server ended keeps none.
- `onAgentDeleted` is the hook for the agents domain's `onDelete`: it drops the agent from the supervisor without a stop effect, aborts a start that runs, revokes the token and removes the container under the mutex (the launcher removes a running one too). When the server wires the control, it registers this hook before the queue's hook, which stays last.

Choices where the spec leaves room:

- The launcher does not report the image ID, so the setup hash gets an empty image ID; a new image means a new container, whose ID is in the hash.
- A failed write of the instruction files fails the start with the cause `container`.

### Restart reconcile

After a server restart the database is the source of truth (spec §2.4). `apps/server/src/chat.ts` runs the container control's `reconcile()` and hands its promise to the chat's `reconcile`; until both are done the chat claims no new turn.

- When the control is created it puts every row of `runtime_containers` back into the supervisor and puts the start of each `ready` or `working` agent back into the start tracker, so a later `die` still ends that start. The steps of a start ran in the old process, so a `starting` agent becomes `stopped`. The old process also ran the `vault run` calls, so their count drops to 0; the audit marks them interrupted when the server starts (§6, `markInterruptedRuns`). A `stopped` or `error` row that still names a container goes into the stop ledger at once, because that container may still run: a start before the launcher has answered stops it first.
- `reconcile()` reads the launcher's `status`. While the launcher does not answer, it asks again every 5 s until `close`, which also aborts the request in flight. An agent that is still running under the start it was restored with is checked even when its status changed in the meantime, e.g. from `ready` to `working` for a message that arrived; other agents whose status changed are left to the start or stop that changed them. A `ready` or `working` agent whose container runs stays as it is. If its container exited, the agent goes to `error` with the cause "container exited", like a `die`. If the container is gone or has another Docker ID, the agent counts as `stopped`, and a running container under the agent's name with another Docker ID is stopped: its token is revoked, its sub-agents are aborted without feedback and its waiting `subagent` entries are discarded. A `stopped` or `error` agent whose container still runs (a stop that failed, or the unfinished start) is stopped now; a stop that fails again goes into the stop ledger, so the next start stops the container first.
- Then the queues go on: a `working` agent without a `sent` entry (the server stopped before the claim) gets `turnEnded` with its next entry. A `ready` agent with a due entry gets `entryQueued`; a `working` agent whose status changed during the wait keeps its turn. A `stopped` agent with a due `message` or `routine` starts. An `error` with a retry pending retries. Then `reevaluate()` sets the idle timers from the stored last activity. A restored `error` with a retry pending retries at once, since the time already waited is not stored. `close()` cancels the supervisor's idle and retry timers.
- The chat's `reconcile` gives every `sent` entry its turn back, in the agent's chain of tasks. If the container is no longer running, the answer is "abgebrochen" (`container-exited`) and the entry `failed`. If no run was recorded, nothing reached Taube, and the turn runs as if just claimed. Otherwise the run is the one with the stored Taube session ID; without that ID it is the record of `sessions list --dispatcher taube-bot:<id>` with its request ID. The chat follows that run with `turns --watch --deltas` (a full snapshot first) and `sessions wait`, then stores the answer once. The turn time limit counts from the run's dispatch. A dispatch of the old process may register only after the restart, so a request that is not listed, or a list that fails, is asked again every 5 s, 7 times in all (about 30 s, `REQUEST_LOOKUP`); a run found late is followed as usual. If Taube still does not list the request, the turn fails with `chat.dispatch-uncertain` and nothing is sent again. The chat's reconcile runs even when the container reconcile failed, and each entry is recovered on its own: an unexpected error fails that entry with `chat.turn-failed` and ends its turn. The reconcile never dispatches to a run whose state it has not confirmed.
- Not built yet: sub-agents (spec §2.4 step 4) and their `sessions watch --all` come with the sub-agents domain; restored statuses keep their sub-agent list until then.

### Queue

`libs/queue` keeps the turns of the main agents in the table `queue` (spec §2.3). It has no routes of its own; the chat and the container control use the service.

- Kinds `message`, `routine` and `subagent`; statuses `waiting`, `sent` (the turn was claimed; Taube registers its run), `done`, `failed` (Taube reported the run as failed, or its dispatch failed) and `discarded`. Allowed changes: `waiting` → `sent` (only through `claimNext`) or `discarded`, `sent` → `done` or `failed`; every other change is rejected with `queue.invalid-transition`. A `sent` entry is never discarded.
- Each agent has its own FIFO in the order entries fall due. `claimNext(agentId, { containerRunning })` takes the next due entry and sets it to `sent` in one synchronous step; it takes nothing while one of the agent's entries is `sent`, so at most one main-agent turn runs per agent. The partial unique index `queue_one_sent_per_agent_idx` guards the same rule in the database.
- After the claim the caller dispatches with the entry's ID, a UUID, as Taube's `--request-id` and records the run with `attachSession`; a failed dispatch is closed with `markFailed`. After a restart a `sent` entry is found by its Taube session ID, or by its request ID when the server stopped before `attachSession` (spec §2.4).
- `STARTS_CONTAINER` says which kinds start a stopped container: `message` and `routine`, never `subagent`. When the container is neither ready nor working, the caller first calls `discardDueFeedback` (due `subagent` entries become `discarded`), then `claimNext(agentId, { containerRunning: false })`, which never returns a `subagent` entry and may return a `message` or `routine` entry that starts the container.
- `enqueueFeedback` handles a sub-agent's end. An end within the 30 s of the pending entry of its session (chat chain or routine session) joins that entry, even while a turn runs or a message waits. A new entry is made only while no turn runs and no `message` or `routine` entry waits, and at most 10 per agent within a rolling hour, counting discarded and failed ones.
- Caps: content at most 64 KiB in UTF-8 (`QUEUE_CONTENT_MAX_BYTES`; else `queue.content-too-large`). A joined report that does not fit is left out: the entry keeps its first part and ends with one marker line. A feedback session ID has at most 200 characters (`FEEDBACK_SESSION_MAX_LENGTH`). `enqueue` takes only `message` and `routine`. CHECK constraints keep kind and status to their values and allow a feedback session only on `subagent` entries.
- The queue does not check that an agent exists (no foreign key between domains); its callers do, e.g. the chat. Deleting an agent deletes all of its entries through the hook `onAgentDeleted`, which the server registers with the agents domain's `onDelete`, after the chat's and the container control's hooks. An agent ID is never given out again (`deleted_agent_ids` in the agents domain), so no new agent inherits a `sent` turn or the feedback count.

## Chat

`libs/chat/{contracts,server-data,server-domain,server-api}` is the chat of a main agent (spec §9.4): routes at `/api/chat/:agentId`, events over the realtime hub, and the turns that the container control's effects `runNextTurn` and `abortRunningTurn` start. `libs/chat/{web-data-access,web-ui,web-feature}` are the agent list and the chat of the app (see Chat, app).

- **Sessions:** Each conversation has a `chat_sessions` row. Its `chat_runs` record Taube request and session IDs, container start IDs and end confirmation. A new conversation starts a new native run and can receive bounded context from previous sessions. Agent instructions and the workspace remain shared. A queued selection in `chat_new_session_requests` targets a particular conversation or a fresh start. Explicitly selecting a compatible conversation continues its own latest run. If continuation fails, the retry uses a fresh request ID, a visible notice and a handover from that conversation only (up to 10 messages and 4,000 characters).
- **History:** The chat interleaves all sessions of one agent by stored message ID. Section anchors survive pagination, renames and deletion of intervening sessions. Reading an earlier section never targets it for sending. The header opens a paginated panel with automatic or edited titles, activity dates and message counts. The app starts fresh after a pause unless the user selects a conversation. A notification can open the original conversation via its request ID. Routine results support quoting into a new conversation. Sessions on another backend are read-only.
- **Session deletion:** The server rejects deletion during queued or running work and while children are active in that session. The transaction removes messages, run mappings, finished child records, summaries, dependent inspections and search entries. Confirmed facts linked to the session can be detached on request. Child identifiers prevent a later snapshot from restoring those records. Workspace files, separate queue and routine records, backend history and existing backups are outside this operation.
- **Memory:** See [session context and memory](../memory.md) for private starts, the summary worker, prompt selection and inspection.
- **Hard rule:** a follow-up goes out with `--request-id` only after the previous run of the session is confirmed ended (`chat_runs.ended`, or a bounded `sessions wait` of 30 s). Taube refuses a follow-up with a request ID to a running session (exit 1): a follow-up queued on a running run cannot claim a request ID. An unconfirmed end therefore falls back to a new backend run within the same conversation.
- **Lost receipts:** when the dispatch's answer is lost on its way (launcher connection dropped, timed out, interrupted, or a receipt that does not parse), Taube may have registered the run. The chat sends the same call once more with the same request ID, which Taube answers with the original receipt (receipt replay); a second lost answer, or Taube's `request_start_uncertain` or `request_id_conflict`, means a run may exist: the turn then fails visibly with `chat.dispatch-uncertain` (answer and queue entry `failed`) and never starts a second run in a new session; the user can send the message again. Only a dispatch Taube refused outright falls back to a new session.
- **Pause:** the state reports `paused` when the idle time passed since the last message, the container is not running, or it was restarted since the last run (start ID differs). It reads only the first 20 waiting messages and counts the rest in the database (`waitingPage` of the queue), and `containersAvailable: false` when the server runs without a launcher, so messages do not wait silently.
- **Turn flow:** the user message is stored before the dispatch, when the turn starts; the reader follows `watchDeltas` (restarted on a gap, at most 3 times) and publishes `chat.delta` in pieces of at most 8,000 characters, split at whole characters; `sessions wait` gives the end. The answer is saved once: partial unique indexes on (request ID, role) for prompt and answer, (request ID, error code) for notices and (Taube session, turn) make a second save a no-op. The queue entry ends `done` for a completed or interrupted run and for a turn the user or the time limit stopped, before or after its dispatch, and `failed` otherwise.
- **Stop:** "Stopp" and the 2 h time limit dispatch `turnAborted` and stop the Taube session; before a dispatch, also in the 30 s wait for the previous run, the turn ends at once. A refused `sessions stop` is tried once more; a second refusal adds a notice `chat.stop-failed` and ends the turn. Otherwise the reader is halted after 30 s at the latest, and the grace timer is cancelled when the run ends first. The answer keeps its text with status `aborted` ("abgebrochen") and the reason, whatever Taube recorded for the stopped run.
- **Broken turns:** an unexpected error stops the Taube run and the reader, stores a `failed` answer with `chat.turn-failed`, publishes `chat.turn` `ended`, fails the queue entry and tells the state machine that the turn ended.
- **Events:** `chat.delta`, `chat.message`, `chat.turn`, `chat.entry` and `chat.container`, in `CHAT_EVENTS`, which `apps/server/src/realtime.ts` adds to the hub's catalog. `chat.message` leaves out a text over 8,000 characters (`textOmitted`) and the tool calls when the event would still pass the hub's 64 KiB (`toolsOmitted`); the app loads the message with `GET /:agentId/messages/:id`. Every publish result is checked: an event the hub drops is logged.
- **Container in the state:** `GET /:agentId` carries the container's state (`container`: state, start phase, error cause and the phase it happened in, running sub-agents) and, while it is in `error` after a failed start (`during: start`; a crash of a running container sends none), the last 200 lines of the failed setup (`setupOutput`, each at most 4,096 characters). `chat.container` publishes every change. `POST /:agentId/retry` is "Erneut versuchen" of a failed container: it sends the container control's retry event and answers 204, or `chat.agent-deleting`.
- **App:** `ChatStore` and `AgentListStore` (`@ngrx/signals`) keep the lists, the open chat and the answer that streams in; `ChatApi` is the only HTTP client. The lazy route `apps/web/src/app/chat.routes.ts` provides `ChatRealtime`, so the socket opens with the first chat page that listens, and `CHAT_SESSION`, through which the chat libraries ask the auth libraries whether the user is still signed in without importing them. The socket closes 5 s after its last listener left, so a move between the list and a chat keeps it. A listener that was there when the connection came up (or came up again) loads its state again, because earlier events are not replayed; one that joins an open connection only loads once, after it subscribed. A reload after a resync merges the newest page into the history the reader has loaded, unless more than a page came since; it also drops a streamed answer that is not the running turn; `chat.delta` only feeds the streamed answer, and `chat.message` replaces it. "Erneut versuchen" on the newest failed answer sends its prompt again as a new message, once per failed answer. The setup output of a failed start is shown without terminal control codes. A saved answer is shown as Markdown (`ta-markdown` of `libs/shared/markdown`, see [Safe display of agent output](#safe-display-of-agent-output)); the answer that streams in stays plain text, so a delta costs one text node, and the saved message replaces it.
- **Deletion:** the server registers the delete hooks in the order chat, container control, queue, vault (`agentDeletionHooks` in `apps/server/src/server-app.ts`; the vault's hook stays last). The chat marks the agent as being deleted first: it refuses new messages with `chat.agent-deleting` and runs no turn, so nothing restarts the container while the control removes it; then it aborts the running turn and closes the sessions. A turn already scheduled checks the mark before it claims an entry. The mark stays until the server restarts, also after a failed delete, which the user retries. The archived chat stays readable under the old ID (spec §9.1); the agents domain never gives that ID out again (`deleted_agent_ids`), so a new agent with the same name gets a new ID and starts with an empty chat.
- **Restart:** `reconcile(containers)` gives every `sent` entry its turn back once the container reconcile is done (see [Restart reconcile](#restart-reconcile)); `runsOfEntry(requestId)` lists the runs of a queue entry with their Taube request IDs.

## Live workspace

The [live workspace](../live-workspace.md) uses session-protected routes under `/api/live/:id`. Reading status and settings requires a session. Saving settings with `PUT /api/live/:id/settings`, starting a container, reading activity or files and opening sockets also require a ten-minute session-bound passkey grant from `/api/live-auth`. Saving writes per-agent settings to SQLite, publishes `skills/<id>/live.json` and closes existing connections.

The server checks the origin on upgrade and rechecks authorization and the container start ID every five seconds. Terminal and desktop sockets use fixed launcher exec commands and bypass the realtime replay buffer. A connected socket refreshes container activity. File reads use pinned Linux directory descriptors under the agent workspace.

The agent image starts Xvnc, XFCE and optional Google Chrome under a dedicated `taube-desktop` user. Thunar, Mousepad and `xfce4-terminal` share its ephemeral home. The desktop cannot access `/workspace`. The Files and Terminal tabs provide separate access to that persistent directory. Landlock limits the supervisor and all descendants even when bind mounts have permissive modes. Google Chrome has an additional narrower policy and runs without its built-in sandbox. The owner enables browser access per agent. Browser tools use a local socket and debugging pipe. The desktop does not publish ports. See the [desktop protocol](../../apps/ta/README.md#desktop-and-browser).

The answer reader projects recent tool activity. A visible Activity panel can also request filtered verification output. The token-guarded `POST /agent/v1/live` accepts batches up to 4,096 characters during a running turn with an active viewer. This buffer expires ten seconds after the last viewer refresh.

## Safe display of agent output

Agent output is untrusted (spec §10.4): it may hold what an agent read on a hostile page. Four layers keep it from running or calling out; each is tested on its own and the Playwright suite (`apps/web-e2e/src/markdown.spec.ts`) sends a hostile answer through all of them.

- **Render (worker):** `libs/shared/markdown` renders the text of a saved answer with `marked` in a Web Worker (`MarkdownWorker` queues one job at a time, gives up after 10 s, ends a worker whose job was aborted). Raw HTML is shown as the text the agent wrote, an image is never loaded (it becomes a link, or its alternative text), a link survives only with `http`, `https` or `mailto`, and a task list is text. The worker highlights explicitly tagged Bash, JavaScript, JSON, Python and TypeScript blocks with highlight.js. Unknown languages, input over 8,192 characters, highlighted HTML over 32,768 characters and grammar errors fall back to escaped code. The worker answers in pieces of whole blocks (about 8 KiB of source each) so the page can insert one piece at a time. A text over 256 KiB (`MARKDOWN_MAX_CHARS`), a failed render and a render over 10 s stay plain text. The messages between page and worker are typed in `@taube-bot/shared/contracts` (`MarkdownRequest`, `MarkdownResponse`).
- **Sanitize (main thread):** DOMPurify has no DOM in a worker, so the page runs it, loaded as a lazy chunk with the first answer. The allowlist covers Markdown tags and the attributes `href`, `title`, `start` and `align`. Only token spans inside code can have one of six approved highlight classes; `href` only with `http`, `https` or `mailto`; every link gets `target="_blank"` and `rel="noopener noreferrer"`. The worker's answer is treated as untrusted too.
- **Insert (Trusted Types):** `createHtmlPolicy` (`libs/shared/trusted-types`) makes the policy `taube-bot-markdown`, whose `createHTML` runs the sanitizer; `appendHtml` is the only place that writes HTML into the DOM, and `tools/workspace-rules` fails on `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` and `bypassSecurityTrust*` anywhere else. The streamed answer is plain text (`{{ }}` interpolation), so a delta is cheap; the saved message replaces it and is rendered once.
- **Policy (CSP):** `CONTENT_SECURITY_POLICY` in `libs/shared/contracts`: `default-src 'none'`, scripts, workers, connections and fonts from this origin only, images from this origin or embedded as `data:` URLs, `require-trusted-types-for 'script'` and a `trusted-types` list of exactly the policy names the app creates. `style-src` keeps `'unsafe-inline'` because Angular inserts component styles at run time and a static host cannot send a nonce per response; scripts have no inline code (the theme script is the file `apps/web/public/theme-init.js`), no `eval` and no foreign origin. Three places carry it and `tools/workspace-rules` keeps them equal: the `<meta>` in `apps/web/src/index.html` (it also covers the dev server and the static server of the e2e build), the header of `serveWebApp` (plus `frame-ancestors 'none'`, `X-Content-Type-Options`, `Referrer-Policy`), and the nginx example in `docs/host-setup.md`. The Playwright fixture `violations` fails any test whose page logs a policy violation.
- **Default policy:** two strings reach a sink without a policy of ours: the address of the Markdown worker (the Angular builder rewrites `new Worker(new URL(…))` only in that form) and the SVG of an icon (`ng-icon` writes it with `innerHTML`). `installDefaultPolicy` in `main.ts` accepts a same-origin network URL only in the Worker constructor and accepts a plain icon (`isIconSvg`) and refuses everything else. Zod's `new Function` probe is switched off (`apps/web/src/zod-config.ts`, a polyfill entry so it runs before any schema loads), because the policy refuses and reports it.

## Launcher

`apps/launcher` with `libs/launcher/*` runs the Docker client; the API schemas live in `libs/platform/launcher-contracts`, which the launcher and the server's typed client (`libs/platform/launcher-client`) share. `docker-compose.yml` runs it (see [Images and Compose](#images-and-compose)). The server imports only `launcher-contracts`; the import rules keep the Docker client in `libs/launcher/server-data` out of it (spec §1.1).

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
- Launcher client (`libs/platform/launcher-client`; API in its README): every answer is a `Result` and is checked against the `launcher-contracts` schemas; it never throws for a failure that can happen and logs nothing. An `AbortSignal` closes an `exec` or `events` stream, but an exec process keeps running until `kill`. The client never reconnects: the caller reconnects `events` and reads `status` to catch up. The time limit (30 s) covers a plain answer or opening an exec stream, not an open stream; `events` has none, because the launcher sends no headers before the first event. A line over 1 MiB ends a stream with `invalid-response`.

| Host path (`DATA/…`) | Target              | `taube` | `agent` | `login-codex` | `login-grok` | `login-claude` |
| -------------------- | ------------------- | ------- | ------- | ------------- | ------------ | -------------- |
| `workspaces/<id>`    | `/workspace`        | rw      | rw      | –             | –            | –              |
| `workspaces`         | `/agents`           | ro      | –       | –             | –            | –              |
| `homes/<id>`         | `/root`             | rw      | rw      | –             | –            | –              |
| `skills/<id>`        | `/opt/taube-skills` | ro      | ro      | –             | –            | –              |
| `global`             | `/root/.agents`     | ro      | ro      | –             | –            | –              |
| `cred/codex`         | `/root/.codex`      | rw      | rw      | rw            | –            | –              |
| `cred/grok`          | `/root/.grok`       | rw      | rw      | –             | rw           | –              |
| tmpfs                | `/run/taube-bot`    | rw      | rw      | –             | –            | –              |

The server publishes each agent's effective skills in `skills/<id>` before startup. The launcher mounts the stable parent so the server can switch `current` while the agent runs. At startup the agent links `.agents/skills`, `.claude/skills` and `.grok/skills` in its workspace to `/opt/taube-skills/current`. It also links the private `/root/.claude/skills` so Grok can discover skills before workspace trust. Shared login folders never receive skill links. Existing paths are preserved. When discovery conflicts with local files, agents can still list available skills with `ta skills list` and read them from the mount. The server registers `ta skills mcp` independently of memory on new chat sessions. A native follow-up keeps the original registration.

Bind sources are host paths: `TAUBE_BOT_DATA` of the launcher names `DATA` on the host, and the directories must exist before `ensure`, because Docker does not create bind sources given as mounts. The server creates `workspaces/<id>` and `homes/<id>` with the agent (see [Agent records](#agent-records)); the launcher refuses a missing one with `launcher.mount-missing` (409).

The server can write below `DATA`, so a compromised server could replace `workspaces/<id>` with a symlink to `/` and have Docker mount the host root. Before `ensure`, `recreate` and `start`, the launcher therefore checks every bind source: each path component below `DATA` must be a real directory, not a symlink, and the resolved path must equal `DATA/<expected path>`. Otherwise it refuses with `launcher.mount-rejected` (403) and logs the container and the code. The launcher sees `DATA` read-only at the same path as on the host, so the paths it checks are the paths Docker mounts (the compose file mounts `DATA:DATA:ro`). The check runs right before Docker mounts; a swap in that short window is not covered.

## Images and Compose

`docker-compose.yml` in the repository root runs `server` and `launcher` and builds the agent image; nginx runs in its own container. The host setup is in [Host setup](../host-setup.md). `tools/deploy-checks` parses the file and the Dockerfiles and fails when a rule below breaks; whether the images build and run is checked on a real Docker host.

| Service    | Image                        | User                                  | Networks                    | Mounts                                                          | Secrets                        |
| ---------- | ---------------------------- | ------------------------------------- | --------------------------- | --------------------------------------------------------------- | ------------------------------ |
| `server`   | `taube-bot/server:current`   | `10001:10001`, file capabilities only | `edge`, `control`, `agents` | `DATA` at `/data`, `DATA/cred` read-only                        | `launcher.secret`, `vault.key` |
| `launcher` | `taube-bot/launcher:current` | root, no capability                   | `control`                   | Docker socket; `DATA` read-only at its host path                | `launcher.secret`              |
| `agent`    | `taube-bot/agent:current`    | root (in agent containers)            | –                           | – (build only, profile `build`; the launcher starts containers) | –                              |

- Networks: `edge` (name `edge`, fixed subnet `EDGE_SUBNET`, default `172.30.0.0/24`), `control` (`internal: true`), `agents` (name `agents`, as the launcher template uses it; fixed subnet `AGENT_SUBNET`, default `172.31.0.0/24`). The server gets the same subnets as `EDGE_SUBNET` and `AGENT_SUBNET`.
- No service publishes a port, none is privileged or on the host network, and server and launcher drop every capability, set `no-new-privileges` and have a read-only root file system.
- The server gets back three file capabilities: `DAC_OVERRIDE`, `DAC_READ_SEARCH` and `FOWNER`. Agents are root in their containers and leave files such as `auth.json` and `.credentials.json` with mode 0600 in 0700 folders below `workspaces`, `homes` and `cred`; without these the server, as user 10001, could not back them up, write into folders an agent created, or empty the trash. `cred` stays a read-only mount. The server is therefore not kept out of any folder below `DATA` by file permissions: a fix for the check-then-mount window of the launcher (see [Launcher](#launcher)) cannot rest on `workspaces` and `homes` being owned by root, and must come from the launcher itself.
- Known limits, accepted for v1: the server mounts all of `DATA` read-write (only `cred` read-only), which is broader than the per-folder list of spec §3.2. Agent containers on `agents` reach the server's app port 8080 as well as the agent port, and each other; the app port still requires a login. `pull_policy: build` rebuilds the server and launcher images on every `docker compose up` (from the build cache when nothing changed). `docker compose down` cannot remove the network `edge` while nginx is attached to it; detach nginx first or stop with `docker compose stop`.
- Secrets come from `/etc/taube-bot/secrets/` as Compose secrets under `/run/secrets`.
- Every base image is pinned by version and by the digest of its multi-arch index (linux/amd64 and linux/arm64). Server and launcher run as Bun bundles on `oven/bun` slim; the healthchecks call `/api/health` and the launcher's `GET /host`.
- Agent image: Debian (`node` trixie slim), tini as PID 1 (`tini -s`, also under the launcher's `--init`), Bun, and pinned build arguments for the Taube CLI, Claude Code, `claude-agent-acp`, Codex, `codex-acp` and Grok, installed globally in `/usr/local` outside the mounted `/root`. `taube-bot-start` writes JSON lines to `/run/taube-bot/phases.jsonl` (`shared-files`, `links`, `cleanup`, `init-done`) and waits; `taube-bot-setup global|agent` runs a setup script. `ta` is added in its own build stage with the `ta` app.

## Taube calls

`libs/platform/taube` builds and runs every Taube CLI call of spec §10.2 through the launcher's `exec`, in the container of an agent. Nothing else in the server starts `taube`. Argv builders, parsers and the client API are in its README.

- Every dispatch carries `--dispatcher taube-bot:<agent-id>`, `--caller-harness taube-bot` and `--detach`; a new session adds `--permission-mode deny` and an `--allow` list. The prompt goes to stdin, never into argv. The mode flag is always `--session-mode`, never `--accept-edits`.
- Every output is checked with a Zod schema before it is typed; the schemas let unknown fields and line types through, as the `@losoft/taube/contract` tells readers to. A delta line must carry the next `seq`: a gap or a line that does not parse ends the stream (`taube.delta-gap`, `taube.invalid-output`) and the caller restarts it, which opens with a full snapshot.
- Caps: a line over 4 MiB, or the stdout of a buffered call over 8 MiB, is refused as `taube.invalid-output`. Every abnormal end (bad frame, cap, abort, a reader that stops early) kills the Taube process in the container; the launcher's answer to the kill is part of the result, so a failed kill is visible. Aborting a signal only closes the connection, so a wait kills the process as well.
- A failed command keeps Taube's `failure.code` from stdout (`failureCode`): Taube prints `request_id_conflict` and `request_start_uncertain` there, while stderr holds only the message. A follow-up sent without a receipt prints `promptDelivered: null` and no code (`deliveryUnknown`); the chat treats all three as a run that may exist and sends nothing again.
- Integration harness (spec §13, `libs/platform/taube-testing`, test code only): without Docker, the launcher client's `exec` runs the pinned Taube CLI as local processes with its test adapter `taube-test-acp`, one folder per agent container. A new dispatch goes to a test target without `--session-mode`, because the adapter offers no modes. The chat's `integration` target runs the chat, the restart reconcile and a comparison of the fake Taube with the real one on it; CI runs it after the unit tests.
- `taube.*` codes stay between server and agent container; the app never sees them (`app-texts.spec.ts` lists the catalog as hidden). `checkTaubeVersion` warns about an untested Taube version and does not refuse it (spec §10.3).

## Sub-agents

An agent starts sub-agents itself with the Taube CLI in its own container. The server has no dispatch of its own for them. It lists running and finished sessions with titles and bounded last events. The agent chat links to a read-only conversation with the stored prompt and result as its offline fallback. Visible lists and open cards renew per-session delta streams for 15 seconds. The server projects tool events to kind and status. Closed cards only read stored records.

The server reads a full list on connect and follows one session stream per running container. The queue bundles direct child feedback for 30 seconds, up to ten entries per hour. A timeout ends activity even when the scoped stop fails. The agent API derives the owner of `ta subagents` from the container token.

## Agent creation and settings

The chat and its agent settings declare `ownHeader` in their route data. When either page opens, the app shell leaves the top bar to the page. The chat gear opens the current agent’s settings. Search and app settings are available in the chat menu. Returning to the agent list restores the global bar.

The signed-in owner opens `/create-agent` from the agent list. The form sends the name, optional instructions and runtime choices to `POST /api/agents`. The server assigns the ID and creates a separate workspace. After creation the app opens the chat using the returned ID. Creating a bot sends no chat message.

The name determines the initial ID. The built-in ID `taube` is reserved. Other collisions receive a numeric suffix. If the connection drops during submission, check the list before retrying because the server may already have created the bot.

Open `/agents/:id/settings` from the chat. The authenticated, uncached `GET /api/logins/targets` returns ready backends and their last advertised model and effort IDs without login challenges. The agent editor sends changed fields to `PATCH /api/agents/:id`. Changing the backend clears its dependent choices unless the same update selects replacements. A null choice uses the backend default.

Agent settings show compact two-line previews of the agent's instructions and `setup.sh`. The separate `/agents/:id/settings/instructions` and `/agents/:id/settings/setup` routes keep Markdown and Bash syntax visible, including the original delimiters. The editable textarea stays mounted while a non-interactive layer styles the same text without interpreting HTML, loading external resources or executing scripts. It follows the native scroll position. Input composition, forced colors and oversized drafts use native text. Saving an agent setup script does not start the container. The existing setup checks apply on its next start.

Each editor updates only its own field. Before saving, it compares that field with a fresh agent response and prompts for a reload on a conflict. This check is not atomic with the write. A change between requests can still be overwritten. The editor blocks replacement of non-regular or oversized setup files and limits each edit to 16 KiB of UTF-8. Navigation away from unsaved changes requests confirmation, except when returning to login.

The per-agent instruction field shows the stored text without the managed working-mode block or global rules. Clearing it saves an empty string. Editing the instruction or working mode refreshes `/workspace/AGENTS.md` without closing the session. A running backend may retain earlier context until a new session starts. If the file write fails, the stored instruction remains unchanged. The file write and database commit are separate, so a later rollback can leave the file ahead of the database until the next render.

Changing the backend, model or effort requires confirmation and is blocked during a turn. The next chat message starts a fresh session. Working mode alone preserves the session. These changes do not require a container restart.

## Backend logins

The signed-in owner opens backend logins from server settings. `GET /api/logins` reports backend status and the current challenges. `POST /api/logins` accepts only validated commands. Both use the session guard and disable caching. Challenges live in server memory and expire after ten minutes. The launcher creates a fresh login container for the chosen backend. The login PTY uses a fixed command from the pinned image and accepts a single line of input only for the current Claude challenge. Startup removes abandoned login containers.

Codex and Grok use their own shared credential directories. Claude has no credential mount. The server seals its token with the vault cipher under a reserved binding and passes it only as an environment variable to the Claude probe and agent containers. The web app sees provider links, device codes and a restricted fallback of recognized text lines. Unknown or sensitive lines are masked. The raw transcript, the pasted code and plaintext tokens stay out of logs, audit events and API responses.

The server checks `taube surfaces <backend> --models` on login, on the first start per backend and after replacement. It publishes only validated identifiers within the global instruction budget. A missing mode blocks dispatch until a new probe or selection confirms it. The owner chooses a Grok mode from the advertised values. Credential rotation waits for an idle agent without sub-agents or vault runs. The next ensure call replaces a container whose token changed. Turn failures with `auth_required` appear in chat and update the status page.

## Vault

The signed-in owner opens the vault from server settings or a pending request in a chat. The app supplies the chat's optional request card component. While the chat is open it checks the entry list every 30 seconds. The owner reviews the requesting agent, programs, host, output mode and public fields before setting a value. The form clears password inputs before dispatch and sends the rules hash from that review. A conflict requires another review and fresh input.

The vault (`libs/vault/*`) keeps secrets for agents (spec §5). It has no proxy that injects secrets into requests.

1. An agent sees and uses only entries assigned to it. Entries it creates are assigned to it.
2. Only the user sets secret fields, in the app (`PUT /api/vault/:id/values`). No agent request carries a value.
3. Nobody can read a secret field back, not even the user: no route and no view has a field for a value, only whether it is set.
4. A value reaches only the process that `vault run` starts, as an environment variable or on stdin. `release()` of `@taube-bot/vault/server-domain` decrypts values for `vault run` only, as `ReleasedValue`s that show `[vault value]` in strings, JSON and logs.
5. The audit records creation, changes, rules, assignments, value sets (field name only), rejections and deletions, each in the same transaction as the change; a refused event rolls the change back. `ta vault list/get` go through the query bundler instead: they are kept in memory and written as one "queried" event when the turn ends, so a restart loses the open ones. Refused agent requests (`get` of an existing entry that is not assigned, and every refused `create` or `update`) go through the same bundler: identical refusals of a turn (same agent, command, name, entry and reason) collapse into one item with a count, and the turn's refusals are written as "refused" events when it ends, so many refused calls cannot flood the audit. Deleting an agent writes its open turns before its assignments are withdrawn.

- **Storage:** each secret field is sealed on its own with AES-256-GCM (random 12-byte IV, 16-byte tag); its additional data is the entry ID and field name, so a value moved to another entry or field does not decrypt. The key is `vault.key` (64 hex digits) in the secrets folder, outside `DATA` and the backup; the server reads it once at start.
- **Key loss:** a value cannot be recovered without the key that sealed it. Each value stores the key ID (an HMAC of a fixed label under the key). With a new key, values under another key ID count as unset and mark their entry `keyLost`; the app lists those entries and the user sets their values again. Without a readable `vault.key` the vault routes answer `vault.key-missing` (503); deleting an agent still withdraws its assignments.
- **States:** `requested` until every secret field holds a value under the current key, then `set`; the user may reject a `requested` entry (`rejected`). Setting values always works and makes a rejected entry `set`.
- **Rules:** type, host, programs and open fields change by the agent only while no value is sealed; after that only the user changes them (E17). The app sends the entry's `rulesHash` (SHA-256 of description, type, host, programs and open fields) with `PUT …/values`; a change since the app read the entry is `vault.rules-changed` and seals nothing, so no value is sealed under rules the user did not see. Entry names are unique across all agents. Programs are base names. Shells and interpreters (`sh`, `bash`, `zsh`, `dash`, `env`, `python`, `node`, `bun`, `perl`, also with a version suffix such as `python3`) are refused for agents; the user adds them only with `confirmInterpreters`.
- **Limits:** 50 entries per agent, however assigned; 10 new entries per agent within 24 hours; 16 secret and 16 open fields, 32 programs, values up to 64 KiB.
- **Agent deletion:** assignments are withdrawn ("revoked" events) and entries the agent created are marked orphaned. The vault's hook runs last, and the agent commands refuse an agent that no longer exists (`vault.agent-not-found`).
- **`release()` contract for `vault run`:** call it immediately before `exec`; it checks assignment, state and key at that moment.
- **`vault run` (spec §5.3):** `ta vault run [--env VAR=ENTRY.FIELD]… [--stdin ENTRY.FIELD] [--timeout SECONDS] -- PROGRAM [ARG…]` posts to `POST /agent/v1/vault-run`; `createVaultRunner` in `libs/vault/server-domain/src/run/` checks the command (audit size, 4 runs per agent, `release`, blocklist, program list of every entry used, host of URL arguments), writes "run-started", starts the program with the launcher's `exec` in the agent's container with the values only in its environment or on stdin, and streams masked output as NDJSON (none for "exit code only") until the `exit` frame; "run-finished" follows. Values go nowhere else: not into argv, the server's environment, logs, the audit or the answer. Masking covers the raw value, base64 (also shifted, as in Basic auth), base64url, URL and JSON escaping, across chunk borders, and a value start cut off at the end. Output is capped at 1 MiB, the time limit is 300 s by default and 1800 s at most; at the limit, or when the call of `ta` ends (Ctrl-C, a closed connection), the process is killed. Runs dispatch `vaultRunStarted`/`vaultRunEnded` to the container control. `PATH` is not forwarded (§5.3 lists it): the image's `PATH` finds the program, so an agent cannot put a directory of its own first.
- Known limits of `vault run`: the blocklist and the host check guard against mistakes only (an allowed program reads config files and follows redirects; scheme-less hosts are not seen); a program given by path (`./gh`) passes the base-name check; output that prints only part of a value, or another encoding (hex, reversed), is not masked; rejected runs are each audited without a rate limit.
- Known limit (spec §5.4, L5): root in the agent container can read `/proc/<pid>/environ` of a `vault run` process; the vault does not protect against an agent with an allowed shell.

## Auth

One user, passkeys only (spec §11.4), through Better Auth with its passkey plugin. Its tables (`auth_*`) live only in the server's database; no agent reaches them (spec §8.5).

- **First passkey:** while no passkey exists, every server start writes a setup token to the server log. A token is random, valid for 30 minutes and single-use; only its SHA-256 digest is stored, and a new token replaces the old one. Without a session, registration needs a valid token (passed as the plugin's `context`); the ceremony uses it up. Better Auth copies `context` into its challenge row; a hook replaces it with the digest there too, so an abandoned ceremony leaves no plain token in the database. The owner user is created with insert-or-ignore, so two first registrations at once both work. `taube-bot-admin setup-token` issues one for recovery.
- **Ceremonies:** user verification (PIN or biometrics) is required for registration and login, since the passkey is the only factor. Each options request stores a challenge for 5 minutes; storing one first deletes the expired ones and, above 10,000 open challenges, the oldest. The rate limit keeps one client far below that cap; a flood from 100 or more clients (each at the limit of 20 per minute for the 5 minutes a challenge lives) can still evict a real login challenge, and that login then has to start again. This is accepted.
- **More passkeys:** only from a signed-in session. The last passkey cannot be removed. Removing a passkey ends the sessions it signed in: each session stores the credential ID of its passkey; after a registration that is the credential Better Auth verified and stored, never the ID the client sent.
- **App pages:** `/login` and `/setup` (`libs/auth/web-*`); `/setup` also takes the recovery token that `taube-bot-admin setup-token` issues. Every other route sits behind the session guard.
- **Sessions:** cookies `Secure` (plain HTTP only for `http://localhost` outside production), `HttpOnly`, `SameSite=Strict`; sliding, ending after 30 days without use. Own routes list the devices and sign out one or all.
- **Requests:** every state-changing request under `/api` must carry `Origin: PUBLIC_ORIGIN`. The client address comes from `X-Forwarded-For` only when the peer is in `EDGE_SUBNET`; it keys the rate limit of the passkey ceremonies (20 per minute; an IPv6 client counts by its /64 network) and goes into the security log. Every response under `/api/auth` carries `Cache-Control: no-store`. The rpID is the host of `PUBLIC_ORIGIN`; changing the domain makes every passkey invalid (L7).
- **Security log:** login, failed login, failed registration, passkey added or removed, setup token issued. Separate from the audit (spec §6). It keeps 90 days and at most 10,000 rows; each new entry deletes older ones, oldest first. 90 days cover a quarter of looking back after a suspected break-in; the row cap bounds what anonymous failed attempts can write.
- **Auth secret:** the key that signs the session cookies (`auth_secret`) is generated at first start and lives in the database. Whoever has a copy of the database, a backup included, can forge session cookies: backups must be kept as secret as the database itself.

## Push

Notifications request the local app icon and a monochrome status badge. The browser and operating system control their placement and the app name in the system header.

The default notification click action navigates the last focused app window or opens one. Completions, routine results, notifications, vault requests and agent failures link to the agent chat by stable ID. Proposals open the built-in chat. Backend mode warnings open logins and host failures open server settings. An expired app session requires a passkey before returning to the requested chat.

A signed-in Chrome device uses Angular SwPush in the production build. The Angular service worker caches shell assets only. Navigation to `/api` and `/ws` is excluded. A subscription includes its topics and format preferences. Settings warns when no device accepts approval requests. Both ordinary completions and feedback completions use the agent topic. Routine, proposal and operations integrations call the application notification port.

The push domain stores VAPID keys and up to 64 subscriptions in the server database. Protect backups accordingly. The client never receives the private key or another subscription. Delivery uses encrypted Web Push to Chrome FCM endpoints only, without redirects. A failed delivery is logged without its endpoint, error details or message. Up to 64 requests run at once with a ten-second timeout. Delivery is best effort and excess requests are dropped. A 404 or 410 removes just that subscription revision.

## Audit

The audit (`libs/audit/*`) is one append-only table, `audit_events`, in the server database. Agents cannot reach it; the user reads it in the app.

- `append()` and `appendEntryChange()` of `@taube-bot/audit/server-domain` are the only write paths; `append()` refuses "changed" also at runtime. Each checks the event against the strict payload schema of its type: a field that is not listed refuses the event, and no schema has a field meant for a secret value. "value-set" records only which field was set and when.
- What the schemas cannot see: free-text fields (a description, an open field's value, a proposal's content) are stored as given. "changed" events go only through `appendEntryChange(event, secretFields)`, which refuses a change that names one of the entry's secret fields; the vault must still never put a secret value into any other field.
- Sizes are capped by `AUDIT_LIMITS` (for example 1024 `argv` items and 64 KiB of `argv` in all, 4096 characters of `cwd`). An event over a cap is refused whole, never cut: `vault run` does not run a command over the cap and records a "run-rejected" event with reason `COMMAND_TOO_LONG` (`command-too-long`) and only the program as `argv`, since the whole command does not fit.
- Reading is tolerant: a stored row that no current schema reads, such as one written in an older shape, is listed as type `unknown` with its stored type and columns, so one old row never breaks `GET /api/audit`.
- At server start, after the migrations, `markInterruptedRuns()` gives every "run-started" without "run-finished" a "run-interrupted" event (spec §2.4 step 6); a second call adds nothing.
- `pruneExpired()` deletes events older than one year; the nightly job that calls it is not built yet.
- `createQueryBundler()` collects `ta vault list/get` calls per agent, Taube session and turn and writes one "queried" event when the turn ends. It also collects refused `ta vault get/create/update` calls, counts identical ones and writes them as one "refused" event at the same time. Memory is bounded: 256 queries and 256 distinct refusals per turn, with an `overflow` count for the rest; 64 open turns, the least recently used flushed when another opens; turns idle for 2 hours flushed at the next call; an agent's turns flushed when it is deleted. A write the audit refuses is logged without its payload and returned. The server derives the turn id; the agent never names it.
- The owner can open the audit in server settings or limit it to an entry from its history link. Both views filter by agent and event type. A turn link selects the matching request in chat. The server checks a reported session against the agent's observed sub-agents before linking to a sub-agent card. Even a matching session ID is a claim by the container.
- `createAuditRoutes({ audit, guard, hasSubagent })` serves `GET /api/audit` (filters `agentId`, `type`, `vaultEntryId`, `from`, `to`; `cursor`, `limit`; newest first). `apps/server/src/server-app.ts` mounts it at `AUDIT_API_PATH` with `requireSession` as `guard` and marks interrupted runs there before the app takes requests.

## Settings

Two kinds (spec §11.3), each with its own place to store and its own screen areas ("Server" and "This device" on `/settings`, as tabs; the area is the query parameter `area`).

- **Server settings** (`libs/settings/{contracts,server-data,server-domain,server-api}`): idle time (5–120 min), `maxRunning` and memory per container, one row in the table `server_settings` with `CHECK` constraints and a `revision` that grows with each save. `GET` and `PATCH /api/settings/server` answer with `ServerSettingsView` (the settings plus Docker's `MemTotal` from the launcher, or `null` when it is unknown). A change of `maxRunning` or memory is saved only when it fits the agent budget (`runtime.memory-over-budget`, `409`) and refused when the host memory is unknown (`settings.host-unavailable`, `503`); the idle time stays changeable. Changes run one after another, each on what the one before saved. A saved change is published as `settings.changed` through the realtime hub and given to the listeners of other domains.
- **Reading them from another domain:** `createServerSettings(...)` of `@taube-bot/settings/server-domain` returns a `ServerSettingsService`. `current()` returns the `RuntimeSettings` (fresh at each call, defaults until the first save) and is the `settings` port of the container control; `onChange(listener)` is where `control.reevaluate()` belongs. `apps/server` creates the service in `startSettings` (`src/settings.ts`) and hands it to `startChat`, which passes it to `startRuntime` (`src/runtime.ts`): `settings.current` is the `settings` port of the container control, `settings.onChange` calls `control.reevaluate()`, and the chat gets the idle time of an agent without its own from `current().idleMinutes`. The host memory comes from the launcher client (`src/host-memory.ts`); without a launcher it is unknown.
- **Server settings in the app** (`@taube-bot/settings/web-data-access/server`, a second entry point so that the lazy settings route carries it): `ServerSettingsStore` (values, `editable`, `failure`), `ServerSettingsLive` (opens `/ws`, reloads after a gap, tells the store whether the device is connected) and `ServerSettingsApi`. Without a connection or while the browser is offline the area is read-only and shows the last values. The session check of the live connection is provided by `apps/web/src/app/settings.routes.ts`, because a domain may not import the data access of another.
- **Device settings** (`@taube-bot/settings/web-data-access`): one JSON object in `localStorage` under `taube-bot.device.v1`, checked with a Zod schema field by field (an invalid field falls back to its default, the others stay). `DeviceSettingsStore` holds it; `ThemeStore` and `LanguageStore` read from it. `FormatSettingsStore` (the `FormatSettings` of `@taube-bot/shared/contracts`) is in the entry `/formats`, because the format functions bring date-fns, which the initial bundle must not carry. The chat options `toolCallsCollapsed` and `enterSends` are part of it.

## Agent API and `ta`

`libs/agent-api/{contracts,server-domain,server-api}` and `apps/ta` (spec §4, §8.2). The server mounts the routes at `/agent/v1` on the agent port (`apps/server/src/agent-api.ts`, `src/agent-app.ts`), behind the subnet check; `ta` is the only client.

- **Token:** every route needs `Authorization: Bearer <token>`. A header over 128 characters or with characters outside base64url is refused before it is looked up; the control's `verifyToken` finds the agent by the token's SHA-256. A stopped, deleted or recreated container has no valid token, and without the launcher no token exists at all, so every call is `401 agent-api.unauthorized`.
- **Rules per route:** a body cap (8 KiB for `notify`, 256 KiB for the vault, 1 KiB where no body is used yet; over it is `413` before reading), strict Zod schemas for body, query and path parameters, `Cache-Control: no-store`, errors as `{"error", "code"}`. No route returns a vault value. `POST /vault-run` (512 KiB body) answers `application/x-ndjson` frames of masked output; its refusals before the start are `{"error", "code"}` with an error status.
- **Taube only:** `ta agents …`, `ta global …` and `ta chat history` call `requireTaube` first, so another agent gets `agent-api.forbidden` before its input is read. `ta chat history` cuts each text at 4,000 characters and marks it `truncated`. The proposal commands return a pending receipt (spec §4.3).
- **`ta notify`:** at most 30 per agent and hour in a sliding window; a refused call is not counted; sub-agents share their main agent's count. The push domain sends the first 100 characters to devices with agent notifications enabled.
- **Vault audit:** `ta vault list|get|create|update` go to the vault's agent commands with a `TurnKey` that the server derives: the agent's `sent` queue entry gives the turn ID (its request ID) and the Taube session; nothing of the request does. `observeTurnEnds` hooks `markDone` and `markFailed` of the queue, so every end of a turn (run end, "Stopp", time limit, failed dispatch, restart reconcile) flushes the turn's bundle with a link to the turn. Calls made while no turn runs, for example by a sub-agent after the main turn, share one bundle per agent that the next turn's end writes without a link. A server restart loses open bundles.
- **`ta`:** a Bun binary (`bun nx build ta`, `-c linux-arm64`, `-c linux-x64`; the agent image builds it for its own platform). It reads the token from `/run/taube-bot/token` and the address from `TAUBE_BOT_API` (`http://server:8081`, set in the agent image). It prints one JSON document on stdout, exit 0; a failure is `{"error", "code"}` on stdout with exit 1, a wrong command line exit 2. It validates every answer against the contracts, sends no redirect-followed token, gives up after 30 s and refuses an answer over 8 MiB.

## Realtime

The server pushes domain events to the app over one WebSocket at `/ws` on the app port (spec §11.5): `libs/platform/realtime/{contracts,server,web}`. The chat publishes its events; the chat pages of the app open the socket (see Chat, app).

- **Upgrade:** needs `Origin: PUBLIC_ORIGIN`, a valid session cookie and a free place: at most 8 connections per session and 32 in all (503 `realtime.too-many-connections`). Clients send nothing but pongs; a message over 1 KiB closes the socket.
- **Events:** the hub checks each payload against the event catalog and a 64 KiB size cap before it numbers it with `seq`; an invalid or oversized event is dropped and logged by type, never by payload. The client checks again.
- **Catch-up:** the stream lives as long as the server process. A reconnect sends `?stream=<id>&lastSeq=<n>` and gets the missed events from a buffer of the latest 1,000 events (at most 8 MiB). When `lastSeq` left the buffer, the catch-up is over 512 KiB or the server restarted, it gets `resync` and the app reloads its state through the API.
- **Slow clients and sessions:** a dropped message or more than 1 MiB unsent drops the connection; the client reconnects and catches up. Every 30 s the hub checks each connection's session again, so a sign-out closes the socket within 30 s (code 4401); two failed checks in a row close it with 1011.

## Data on the host

All application data lives in one host directory, `DATA`. The named volume `skills-api` holds only the installer socket.

```
DATA/
  db/            SQLite database of the server (taube-bot.sqlite)
  workspaces/<id>/  workspace per agent (instructions, notes, inbox, tasks, setup.sh)
  skills/<id>/   published skill generations per agent, current points at the active one
  homes/<id>/    home per agent (~/.taube, ~/.claude, installed tools)
  global/        AGENTS.md and setup.sh for all agents, rendered by the server
  cred/          shared Codex and Grok logins
  backup/        nightly backups, kept 7 days; pre-migration-<UTC time>.sqlite before each migration
  trash/         deleted agents, kept 30 days
```

The vault key and the launcher secret live outside `DATA` and outside the backup. The auth secret does not (see Auth), so a backup is as secret as the database.

## Repository map

One row per app, tool, domain or library group. A new library inside a listed group needs no edit here; a new domain, app or tool needs one row. The architecture test in `tools/workspace-rules` fails when a project matches no row or a row matches nothing. The path of a row is exact or ends in `/*` for every project directly below it. Status `exists` is an Nx project, `folder` a plain folder in the repository (the test checks that it exists), `planned` a part of the design that is not built yet (not checked). Each library has a `README.md` with its purpose, public API and tests; the tag scheme is in [Conventions](conventions.md#structure), the library types in [Dependency rules](#dependency-rules).

| Path                       | Status | Content                                                                                                                                                            |
| -------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/web`                 | exists | Angular PWA                                                                                                                                                        |
| `apps/web-e2e`             | exists | Playwright E2E, Chrome desktop and Pixel 7; the tests run on Bun                                                                                                   |
| `apps/server`              | exists | Hono on Bun: `src/app.ts` builds the app API, `src/agent-app.ts` the agent API, `src/main.ts` serves both                                                          |
| `apps/launcher`            | exists | Launcher start: config, secret, Docker socket, Bun server on port 9000                                                                                             |
| `apps/ta`                  | exists | `ta` CLI with `vault run`, compiled with Bun for Linux on ARM64 and x64                                                                                            |
| `libs/routines/*`          | exists | Routine scheduling, history and management (§7)                                                                                                                    |
| `libs/agent-api/*`         | exists | Agent API for `ta`: container token check, notify limit, vault calls, commands only Taube may use                                                                  |
| `libs/agents/*`            | exists | Agent records, instruction files, setup scripts                                                                                                                    |
| `libs/audit/*`             | exists | Append-only audit events and their API                                                                                                                             |
| `libs/backup/*`            | exists | Nightly database and file snapshots, rotation and failure reporting (§14.1)                                                                                        |
| `libs/chat/*`              | exists | Chat of a main agent: sessions, handover, turns, stop; agent list and chat pages of the app                                                                        |
| `libs/auth/*`              | exists | Passkey login with Better Auth, security log, sessions; login, setup and settings pages of the app                                                                 |
| `libs/launcher/*`          | exists | Docker client, fixed container template and launcher API; private to `apps/launcher`                                                                               |
| `libs/queue/*`             | exists | Turn queue per agent                                                                                                                                               |
| `libs/subagents/*`         | exists | Session observation, scoped stop, lifecycle and feedback                                                                                                           |
| `libs/search/*`            | exists | FTS5 search, archived conversation excerpts and search page                                                                                                        |
| `libs/runtime/*`           | exists | Container state machine and container control                                                                                                                      |
| `libs/push/*`              | exists | Session-protected Web Push, VAPID, subscriptions, localized delivery                                                                                               |
| `libs/settings/*`          | exists | Server settings (idle time, memory budget) and settings of this device; the settings page of the app                                                               |
| `libs/logins/*`            | exists | Backend settings, login PTYs, encrypted credentials and mode checks                                                                                                |
| `libs/vault/*`             | exists | Vault entries, assignments, sealed values per field, rules, states and key loss; app routes                                                                        |
| `libs/platform/realtime/*` | exists | WebSocket at `/ws`: protocol, server hub and route, app client                                                                                                     |
| `libs/platform/*`          | exists | Domain-free server and platform code: config, logger, database, launcher contracts and client, Taube calls                                                         |
| `libs/shared/*`            | exists | Domain-free code: contracts, util, UI base components, Spartan helm, i18n, `markdown` (worker, sanitizer, `ta-markdown`), `trusted-types` (Trusted Types policies) |
| `migrations/`              | folder | Drizzle migrations as SQL, checked in                                                                                                                              |
| `images/server`            | folder | Dockerfile of the server                                                                                                                                           |
| `images/launcher`          | folder | Dockerfile of the launcher                                                                                                                                         |
| `images/skills`            | folder | Dockerfile and health check of the skills installer                                                                                                                |
| `images/agent`             | folder | Dockerfile of the agent image, start script, `taube-bot-setup`                                                                                                     |
| `tools/workspace-rules`    | exists | Tag scheme, import rules for ESLint, architecture test                                                                                                             |
| `tools/deploy-checks`      | exists | Static checks of `docker-compose.yml` and the Dockerfiles                                                                                                          |

A domain gets only the library types it needs: `contracts`, `server-api`, `server-domain`, `server-data`, `web-data-access`, `web-feature`, `web-ui`, `util`.

### Dependency rules

`bun run check` enforces these rules: `@nx/enforce-module-boundaries` with the constraints built from `tools/workspace-rules/src/tag-scheme.mjs`, and the rule `taube-bot/domain-public-api` for imports between domains. Each library's own `README.md` (purpose, public API, tests; see the [template](lib-readme-template.md)) sits in its folder under `libs/`.

- Web and server: `platform:web` imports `platform:web` and `platform:shared`; `platform:server` imports `platform:server` and `platform:shared`; `platform:shared` imports only `platform:shared`.
- Inside a domain, only downwards: `server-api` → `server-domain` → `server-data`; `web-feature` → `web-ui`, `web-data-access`. `web-ui` imports neither a store nor an API client. Every type may use `contracts` and `util`; all but `contracts`, `util` and `web-ui` may use `libs/platform`.
- Between domains: only through `contracts` or the public `index.ts` of a `server-domain`, and only along this table. `libs/shared` and `libs/platform` are open to every domain. Cycles are forbidden.
- Apps, E2E and tools (`type:app`, `type:e2e`, `type:tool`) may import every library they wire, within their platform.
- `libs/launcher/*` holds the Docker client and is private to the launcher: only `apps/launcher` and the launcher libraries import it (`PRIVATE_SCOPES` in `tag-scheme.mjs`). The server and every other app use `libs/platform/launcher-contracts` and the launcher API (spec §1.1).

| Domain      | May depend on                                                      |
| ----------- | ------------------------------------------------------------------ |
| `chat`      | `agents`, `queue`, `runtime`                                       |
| `subagents` | `agents`, `chat`                                                   |
| `routines`  | `agents`, `chat`                                                   |
| `vault`     | `audit`                                                            |
| `runtime`   | `agents`, `queue`                                                  |
| `settings`  | `runtime`, `push`                                                  |
| `search`    | `chat`, `subagents`                                                |
| `agent-api` | `agents`, `audit`, `chat`, `queue`, `routines`, `runtime`, `vault` |

Add a row here and in `DOMAIN_DEPENDENCIES` of `tools/workspace-rules/src/tag-scheme.mjs` in the same change; the architecture test fails when they differ.

## Proposal review

Taube submits agent fields with `ta agents create --json JSON` or `ta agents update ID --json JSON`. The JSON uses the same fields as the corresponding app route. Deletion uses `ta agents delete ID`. The global commands `ta global instructions --text TEXT` and `ta global setup --text TEXT` replace a complete file. The server validates the input, saves the proposal without an expiry and requests a push. No container route makes a decision.

The app lists pending changes with `GET /api/proposals?offset=N` and sends a session-authenticated `POST /api/proposals/:id/accepted` or `POST /api/proposals/:id/rejected`. SQLite stores the decision, audit event and Taube chat notice together. A failed operation leaves the proposal pending. Agent cleanup hooks and filesystem operations are outside SQLite rollback. Only the ID, action and decision enter the next Taube prompt. A successful dispatch acknowledges that batch. The owner can also edit both global files in server settings through `GET` and `PUT /api/proposals/global`. The runtime reads the saved files for each container start.
