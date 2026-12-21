# platform-realtime-server

## Purpose

The server side of the WebSocket (spec §11.5). The hub numbers events with `seq`, keeps the
latest 1,000 for clients that reconnect, and sends `resync` when `lastSeq` left the buffer or
the server restarted. Every 30 s it sends a heartbeat and checks each connection's session
again, so a sign-out closes the socket within 30 s. The route checks `Upgrade`, `Origin`,
the resume query and the session before it upgrades.

## Public API

- `createRealtimeHub({ events, clock, logger })`: `publish(type, payload)` checks the payload against the catalog and drops and logs an invalid one; `open`, `close`, `stop`
- `createRealtimeRoutes({ hub, publicOrigin, isSignedIn })`: `GET /` to mount at `REALTIME_PATH`
- `realtimeWebSocketHandler`: pass it as `websocket` to `Bun.serve`
- Types `RealtimeHub`, `RealtimeConnection`, `RealtimeConnections`, `RealtimeHubOptions`, `RealtimeRoutesOptions`

## Tests

`bun nx test platform-realtime-server`: the hub and buffer with a manual clock and fake
connections, and the routes against a real `Bun.serve` with a WebSocket client.
`apps/server/src/server-app.spec.ts` covers the wiring with a real passkey login.
