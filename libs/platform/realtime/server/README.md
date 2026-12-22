# platform-realtime-server

## Purpose

The server side of the WebSocket (spec §11.5). The hub numbers events with `seq`, keeps the
latest 1,000 (at most 8 MiB) for clients that reconnect, and sends `resync` when `lastSeq` left
the buffer, the catch-up exceeds 512 KiB or the server restarted. It drops a client that cannot keep up, so it reconnects and
catches up. Every 30 s it sends a heartbeat and checks each session again; a sign-out closes
the socket within 30 s, two failed or timed-out (10 s) checks in a row close it with 1011. The route checks
`Upgrade`, `Origin`, the resume query, the session and the connection limits before it upgrades.

## Public API

- `createRealtimeHub({ events, clock, logger, limits })`: `publish(type, payload)` refuses and logs an invalid or too large event; `admit(sessionId)`, `close`, `stop`
- `createRealtimeRoutes({ hub, publicOrigin, session })`: `GET /` to mount at `REALTIME_PATH`
- `realtimeWebSocketHandler`: pass it as `websocket` to `Bun.serve` (64 KiB shared inbound limit, 1 MiB backpressure). The `/ws` route also enforces its own 1 KiB inbound limit.
- `DEFAULT_HUB_LIMITS`, `MAX_FAILED_SESSION_CHECKS`, `SESSION_CHECK_TIMEOUT_MS`, `INBOUND_MESSAGE_LIMIT_BYTES`, `BACKPRESSURE_LIMIT_BYTES`, and the types

## Tests

`bun nx test platform-realtime-server`: the hub and buffer with a manual clock and fake
connections (slow, failing), the Bun send results, and the routes against a real `Bun.serve`.
`apps/server/src/server-app.spec.ts` covers the wiring with a real passkey login.
