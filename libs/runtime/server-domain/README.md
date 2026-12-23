# @taube-bot/runtime/server-domain

## Purpose

The container state machine of spec §2.1 as pure logic, the supervisor that keeps one status per agent and runs its timers and slots (spec §2, §8.4), and the container control that carries out its effects with the launcher, the queue and the setup runs (spec §2.2, §3.3, §8.2).

## Public API

`liveRequested` follows the normal start and slot allocation path for a stopped container. In ready and working states it refreshes activity.

- The optional `checkBackend` port checks the target before setup and returns the cause of a failed start. A fresh or replaced container triggers another check.

- `transition(status, event)`: the next status and the effects to carry out, in order; it reads no clock. An event that does not apply in a state changes nothing.
- `createContainerSupervisor(deps)`, `ContainerSupervisor`: `dispatch`, `status`, `lastActivityAt`, `reevaluate`, `restore` (with a `StoredAgent`), `forget`. It runs the idle and retry timers on an injected `Clock` and hands out the `maxRunning` slots.
- `chooseEviction(candidates)`: the agent idle longest among those without activity, to free a slot.
- `resolveIdleMinutes`, `isIdleFor`: the agent's own idle time, else the global one.
- `createAgentMutex(clock)`, `AgentMutex`: runs tasks of one agent one after another and gives up after a timeout.
- `openContainerControl(setup)`, `createContainerControl(deps)`, `ContainerControl`: `dispatch`, `status`, `stopIdle` (owner request for a specific ready start without pending work, resolves after the launcher stop), `isTurnRunning`, `setupOutput`, `verifyToken`, `reevaluate`, `listen`, `reconcile` (the restart reconcile of spec §2.4: stored states come back when the control is created, `reconcile` checks them against the launcher and goes on with the queues; a restored `error` with a retry pending retries at once, since the time already waited is not stored), `close` (also cancels the idle and retry timers), and `onAgentDeleted` for the agents domain's delete hooks (register it before the queue's).
- `ControlPorts`, `ControlDependencies` (its optional port `onStatusChange` reports every stored status), `StartConfig`, `AgentForStart`, `ForwardedEffect`, `InitReport`: ports and data of the container control.
- `Transition`, `RuntimeChange`, `SupervisorDependencies`: types of the results and ports.

## Tests

`bun nx test runtime-server-domain`: specs for transitions, idle time, eviction, the supervisor and the mutex with a manual clock; `control/*.spec.ts` run the container control against the fake launcher (`@taube-bot/platform/launcher-client/testing`); `control-restart.spec.ts` opens a second control on the same database to test the restart.
