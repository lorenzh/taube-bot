# @taube-bot/settings/server-domain

## Purpose

The server settings (spec §11.3, §8.4): idle time, `maxRunning` and memory per container, one set for all devices. A change of `maxRunning` or the memory saves only when it fits the agent budget (host memory minus 2 GiB, E72). Each saved change goes to every open device as `settings.changed` and to the listeners of other domains.

## Public API

- `openServerSettings({ db, clock, logger, hostMemoryBytes, publish })` on the database, or `createServerSettings(deps)` on a repository: a `ServerSettingsService`.
- `current()`: the `RuntimeSettings` the container runtime reads, fresh at every call (defaults until the first save). `apps/server/src/runtime.ts` passes it as `settings` of the container control and calls `control.reevaluate()` from `onChange`; the chat reads the default idle time here.
- `onChange(listener)`: called after every saved change with the runtime settings, for `control.reevaluate()`; returns its remover.
- `view()`: saved values with revision, plus the host memory (`null` when the launcher cannot be asked).
- `update(change)`: validates the budget, saves, publishes. Changes run one after another, each on what the one before saved. Errors: `settings.host-unavailable`, `settings.save-failed`, `runtime.memory-over-budget`, `runtime.invalid-memory-input`.

## Tests

`bun nx test settings-server-domain`: defaults, budget refusals, no host memory, one event per real change, concurrent changes, a failed save and a failing listener.
