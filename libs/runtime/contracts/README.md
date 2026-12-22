# @taube-bot/runtime/contracts

## Purpose

Types and rules of the container runtime (spec §2.1, §2.2, §8.4): the status of an agent's container, the events that change it, the work a change asks for, and the settings and memory budget.

## Public API

The `liveRequested` container event requests a workspace start or refreshes activity without a queue entry.

- `ContainerStatus`, `ContainerState`, `StartPhase`, `FailureCause`, `StartId`: the state of one container as the server keeps it and the app shows it.
- `ContainerEvent`, `ExitCause`, `StartFailureCause`, `NextEntry`: what happened to a container.
- `ContainerEffect`: work that a transition asks for, as data.
- `RuntimeSettings`, `IdleMinutes`, `MaxRunning`, `MemoryPerContainerMib`: server settings of the runtime.
- `agentBudgetMib`, `checkMemoryBudget`, `largestMemoryPerContainerMib`: the memory budget (host RAM minus 2 GiB).
- Constants: `CONTAINER_STATES`, `START_PHASES`, `FAILURE_CAUSES`, `TURN_ABORT_REASONS`, `START_RETRY_DELAYS_MS` (30 s, 2 min), `DEFAULT_MAX_RUNNING`, `MEMORY_PER_CONTAINER_MIB`, …
- `RUNTIME_ERROR`, `RuntimeErrorCode`: error catalog.
- Entry `@taube-bot/runtime/contracts/settings`: only the settings, the memory budget, their constants and the error catalog, for lazy pages of the app. Without it the status schema (`z.discriminatedUnion`) would stay in the initial bundle.

## Tests

`bun nx test runtime-contracts`: specs for the settings and the memory budget.
