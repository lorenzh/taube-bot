# @taube-bot/platform/taube

## Purpose

Builds and runs the Taube CLI calls of spec §10.2 through the launcher's `exec`, in the container of an agent. Nothing else in the server starts `taube`. Output is capped (4 MiB per stream line, 8 MiB per command); a breach, a bad frame, an abort or a delta gap ends the call and kills the Taube process.

## Public API

- `createTaubeClient(launcher)` returns a `TaubeClient`: `dispatchNew`, `dispatchFollowUp`, `stopSession`, `listSessions`, `waitForSession`, `readTurns`, `watchDeltas`, `watchSessions` (`TaubeStream`, with `stop()`), `readSurface`, `readVersion`, `applyConfig`, `readEffectiveConfig`. Calls return a `TaubeResult`: a launcher code, `taube.invalid-output`, `taube.delta-gap` (`Failure`, with the answer to a kill in `kill`) or a `CommandFailure` with the exit code and the end of stderr.
- Argv builders (`newSessionArgv`, `followUpArgv`, `turnsWatchArgv`, `configArgvs`, …) and `Scope` (`mainScope`, `subagentScope`, `ALL_SCOPE`). One `--session-mode` per backend.
- `parseDeltaLine`, `parseSessionEventLine`: lines of `sessions turns --deltas` and `sessions watch` as the types of `@losoft/taube/contract` (same version as the agent image).
- `checkTaubeVersion`, `TESTED_TAUBE_VERSIONS`, `TAUBE_ERROR`.

## Tests

`bun nx test platform-taube`: specs for the argv per backend, the parsers (synthetic fixtures), the version check and the client against the fake launcher of `@taube-bot/platform/launcher-client/testing`.
