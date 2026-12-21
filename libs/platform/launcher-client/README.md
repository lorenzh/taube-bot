# @taube-bot/platform/launcher-client

## Purpose

The server's typed client of the launcher API (spec §8.1). It sends the shared secret as a bearer token and checks every answer against the launcher contracts. It never throws for a failure that can happen and logs nothing, so neither the secret nor env values or exec stdin leave it.

## Public API

- `createLauncherClient(options)` returns a `LauncherClient` with `host`, `status` (ends early on an optional `signal`), `ensure`, `recreate`, `start`, `stop`, `remove` (`ContainerOperations`), `exec`, `input`, `kill` (`ExecOperations`, `ExecSession`) and `events` (`EventOperations`, an NDJSON event stream; the caller reconnects and reads `status` to catch up). Calls return a `LauncherClientResult`.
- `DEFAULT_TIMEOUT_MS` (30 s), `LauncherClientOptions`.
- `loadLauncherSecret`, `LAUNCHER_SECRET_FILE`, `MIN_SECRET_LENGTH`: read the shared secret file.
- `LAUNCHER_CLIENT_ERROR`, `LauncherClientErrorCode`: error codes of the client itself, besides those of the launcher.

## Tests

`bun nx test platform-launcher-client`: specs for calls, exec, events, the NDJSON stream and the secret, against the fake launcher.

Testing: `src/testing/` holds a fake launcher server on loopback (`startFakeLauncher`, `useFakeLauncher()`) for tests of other projects.
