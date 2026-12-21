# @taube-bot/platform/launcher-contracts

## Purpose

The contract of the launcher API shared by the launcher and the server (spec §8.1): routes, headers, request and response schemas, container names, roles and error codes.

## Public API

- `LAUNCHER_ROUTES`, `LAUNCHER_PORT`, `LAUNCHER_AUTH_HEADER`, `LAUNCHER_AUTH_SCHEME`, `NDJSON_CONTENT_TYPE`: route paths and transport constants.
- `ContainerName`, `agentContainerName`, `loginContainerName`, `containerTarget`: `agent-<id>` and `login-<backend>` names and what they point to.
- `ExecId`, `execIdFor`, `execContainer`: exec IDs that carry their container.
- `EnsureRequest`, `ExecRequest`, `ExecInputRequest`, `KillRequest`, `ContainerLimits`, `Role`, `KillSignal`: request schemas.
- `ContainerStatus`, `EnsureResponse`, `ExecFrame`, `HostInfo`, `LauncherEvent`, `StatusResponse`: response schemas.
- `LAUNCHER_ERROR`, `LauncherErrorCode`, `LauncherErrorBody`: error catalog.
- `ROLES`, `AGENT_ROLES`, `LOGIN_BACKENDS`, `TAUBE_AGENT_ID`: role constants.

## Tests

`bun nx test platform-launcher-contracts`: exec ID round trips. The schemas are exercised by the specs of the launcher libraries.
