# platform-realtime-web

## Purpose

The app's WebSocket client (spec §11.5, §10.4). It checks every message and every event
payload with Zod and drops and logs what does not match, so a store never sees it. It
reconnects with backoff (1, 2, 5, 10, then every 30 s) and resumes after the last `seq`. It
asks the app to reload after `resync`, reconnects after 60 s without any message, and stays
closed after close code 4401, which means the session ended.

## Public API

- `createRealtimeClient({ url, events, onEvent, onResync, onStatus })`: `start()`, `stop()`
- `realtimeUrl(location, path)`: `wss://host/ws` (or `ws://` on plain HTTP)
- `RECONNECT_DELAYS_MS`, `SILENCE_LIMIT_MS`
- Types `RealtimeClient`, `RealtimeClientOptions`, `RealtimeStatus`, `RealtimeSocket`, `RealtimeTimers`, `RealtimeLog`

## Tests

`bun nx test platform-realtime-web` (plain TypeScript, `bun test`): the client with a fake
socket and fake timers (`src/testing/fake-timers.ts`).
