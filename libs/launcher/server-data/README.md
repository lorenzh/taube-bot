# @taube-bot/launcher/server-data

## Purpose

The Docker Engine client of the launcher: only the calls the launcher needs, over the Docker unix socket, with hijacked connections for exec streams. No image pull, no network or volume changes.

## Public API

- `createDockerEngine({ socketPath, clock, … })` returns a `DockerEngine`: `info`, `imageId`, `inspectContainer`, `listContainers`, `createContainer`, `startContainer`, `stopContainer`, `removeContainer`, `createExec`, `startExec`, `inspectExec`, `events`.
- `DockerResult`, `ExecStream`, `ExecChunk` and the Docker body and answer types (`ContainerCreateBody`, `DockerContainer`, `DockerEvent`, …).
- Fake for tests: `startFakeDockerEngine(routes)`, `muxFrame`, `FakeDockerEngine`, `FakeRoutes`, `RecordedRequest`: a Docker Engine HTTP API on a unix socket.

## Tests

`bun nx test launcher-server-data`: specs for the engine client and the exec stream demux, against the fake. Only a real Docker host shows how Docker itself answers.
