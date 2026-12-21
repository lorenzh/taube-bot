# @taube-bot/runtime/server-domain

## Purpose

The container state machine of spec §2.1 as pure logic without Docker or database, plus the supervisor that keeps one status per agent and runs its timers and slots (spec §2, §8.4).

## Public API

- `transition(status, event)`: the next status and the effects to carry out, in order; it reads no clock. An event that does not apply in a state changes nothing.
- `createContainerSupervisor(deps)`, `ContainerSupervisor`: `dispatch`, `status`, `lastActivityAt`, `reevaluate`, `restore`, `forget`. It runs the idle and retry timers on an injected `Clock` and hands out the `maxRunning` slots.
- `chooseEviction(candidates)`: the agent idle longest among those without activity, to free a slot.
- `resolveIdleMinutes`, `isIdleFor`: the agent's own idle time, else the global one.
- `createAgentMutex(clock)`, `AgentMutex`: runs tasks of one agent one after another and gives up after a timeout.
- `Transition`, `RuntimeChange`, `SupervisorDependencies`: types of the results and ports.

## Tests

`bun nx test runtime-server-domain`: specs for start and running transitions, idle time, eviction, the supervisor and the mutex, with a manual clock.
