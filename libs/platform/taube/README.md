# @taube-bot/platform/taube

## Purpose

Builds and runs the Taube CLI calls of spec §10.2 through the launcher's `exec`, in the container of an agent. Nothing else in the server starts `taube`. Output is capped (4 MiB per stream line, 8 MiB per command); a breach, a bad frame, an abort or a delta gap ends the call and kills the Taube process.

## Public API

- `parseSurface` reads the model, effort and mode lists from a probe in a login or agent container.

- `createTaubeClient(launcher)` returns a `TaubeClient`: `dispatchNew`, `dispatchFollowUp`, `stopSession`, `listSessions`, `waitForSession`, `readTurns`, `watchDeltas`, `watchSessions` (`TaubeStream`, with `stop()`), `readSurface`, `readVersion`, `applyConfig`, `readEffectiveConfig`. Calls return a `TaubeResult`: a launcher code, `taube.invalid-output`, `taube.delta-gap` (`Failure`, with the answer to a kill in `kill`) or a `CommandFailure` with the exit code, the end of stderr, `failureCode`, the `failure.code` Taube prints on stdout (such as `request_id_conflict`), and `deliveryUnknown` when stdout says `promptDelivered: null` (a follow-up sent without a receipt; `dispatchFollowUp` passes `--output json` so that Taube prints it).
- `WaitedSession` (`waitForSession`): the record with `turnNumber` (null before the first turn) and `result`, a `WaitResult` (`text`, `source`, `turnNumber`) or null for a run that did not complete.
- Argv builders (`newSessionArgv`, `followUpArgv`, `turnsWatchArgv`, `configArgvs`, …) and `Scope` (`mainScope`, `subagentScope`, `ALL_SCOPE`). One `--session-mode` per backend.
- `parseDeltaLine`, `parseSessionEventLine`: lines of `sessions turns --deltas` and `sessions watch` as the types of `@losoft/taube/contract` (same version as the agent image).
- `checkTaubeVersion`, `TESTED_TAUBE_VERSIONS`, `TAUBE_ERROR`.

`memoryTools` on new sessions registers a fixed stdio memory server in the agent container. The command carries no credentials. Native follow-ups inherit the original registration.

## Tests

`bun nx test platform-taube`: specs for the argv per backend, the parsers (synthetic fixtures), the version check and the client against the fake launcher of `@taube-bot/platform/launcher-client/testing`.

`skillTools` registers the internal `ta skills mcp` server independently of `memoryTools`, and with it `ta browser mcp`, the tools of the on-demand desktop browser in the agent container (`apps/ta` README, "Desktop and browser"). Native follow-ups inherit these settings.
