# @taube-bot/launcher/server-domain

## Purpose

The launcher operations of spec §8.1 on a `DockerEngine`: ensure, recreate, start, stop and remove agent and login containers, run execs and stream events. Requests arrive already validated.

## Public API

- `createLauncher({ docker, dataDir, … })` returns a `Launcher`: `host`, `status`, `events`, `ensure`, `recreate`, `start`, `stop`, `remove`, `exec`, `input`, `kill`. Each returns a `LauncherResult`; `exec` returns an `ExecSession`.
- `loadLauncherConfig(env)`, `LauncherConfig`, `LauncherConfigResult`: reads the environment once at start; `TAUBE_BOT_DATA` is the host path of `DATA`, because Docker resolves bind sources there.
- `parseSecret`, `MIN_SECRET_LENGTH`, `LAUNCHER_SECRET_FILE`, `DEFAULT_DOCKER_SOCKET`: the shared secret (at least 32 characters) and defaults.

## Tests

`bun nx test launcher-server-domain`: specs for ensure, lifecycle, exec, events, the container template (mounts, limits, bind sources) and the config. They run on the fake Docker engine of `launcher-server-data`; fixtures are in `src/testing/`.
