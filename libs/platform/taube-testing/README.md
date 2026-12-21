# @taube-bot/platform/taube-testing

## Purpose

Test harness of spec §13 without Docker: `exec` of the launcher client runs the pinned Taube CLI (`@losoft/taube`, the agent image's version) as local processes with its test adapter `taube-test-acp`, one folder per agent container. Test code only; Linux only (it finds processes in `/proc`).

## Public API

- `startLocalTaube({ scenarios })` returns a `LocalTaube`: `launcher` (`exec`, `input`, `kill` of `ExecOperations`), `client` (the server's `TaubeClient` on it), `route(name?)` (new dispatches go to a scenario's target, else to the echo target; a test target named in the argv, as for a simulated sub-agent, runs as it is), `killContainer` (SIGKILL to every process of the container, detached runs included, like a hard stop) and `close`.
- `localArgv`: how a container argv runs here. `taube` is the CLI on Bun; `dispatch <backend>` goes to the test target without `--session-mode`, because `taube-test-acp` offers no session modes; `--cwd /workspace` is the container's folder. Everything else stays as the server sent it.
- `Scenario`, `ECHO_TARGET` (`test-acp: <prompt>`), `scenarioTarget`, `TAUBE_CLI`, `TEST_ADAPTER`, `EXEC_ID_ENV`.

Limits: Taube runs on Bun, not on Node as in the image; no launcher HTTP layer, no output cap, no TTY; a container is never stopped, so an exec after `killContainer` runs as in a restarted container. The test adapter keeps sessions in memory, so a follow-up fails with `load_unsupported`.

## Tests

`bun nx test platform-taube-testing`: the argv mapping and the local exec (frames, stdin, a kill that reaches detached children, abort). The chat's `integration` target (`bun nx integration chat-server-domain`) uses the harness against the real Taube.
