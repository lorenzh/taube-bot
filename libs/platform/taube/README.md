# platform-taube

Builds and runs the Taube CLI calls of spec §10.2 through the launcher's `exec`, in the
container of an agent. Nothing else in the server starts `taube`.

## Public API (`@taube-bot/platform/taube`)

- `createTaubeClient(launcher)`: dispatch (new session, follow-up), stop, list, wait, turns,
  live deltas, `sessions watch --all`, surfaces, version, configuration. Every method answers
  with a `TaubeResult`: a launcher code, `taube.invalid-output`, `taube.delta-gap` or a
  `CommandFailure` with the exit code and the end of stderr.
- Argv builders (`newSessionArgv`, `followUpArgv`, `turnsWatchArgv`, `configArgvs`, …) and
  `Scope` (main agent, sub-agent dispatcher or `--all`). One `--session-mode` per backend.
- Parsers for the output of each command; `sessions watch` and `sessions turns` lines come
  out as the types of `@losoft/taube/contract` (same version as the agent image).
- `checkTaubeVersion` and `TESTED_TAUBE_VERSIONS`.

Output is capped (4 MiB per stream line, 8 MiB per command); a breach or a delta gap ends the
call and kills the Taube process.

## Tests

`bun nx test platform-taube`. The client runs against the fake launcher of
`@taube-bot/platform/launcher-client/testing`; the fixtures are synthetic.
