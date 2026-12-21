# platform-realtime-web

## Purpose

The app's WebSocket client (spec §11.5, §10.4). It checks every message and every event
payload with Zod and drops and logs what does not match or is over 64 KiB, so a store never
sees it. It reconnects with backoff (1, 2, 5, 10, then every 30 s), resumes after the last
`seq` and treats a `seq` that does not follow as a gap. It asks the app to reload after
`resync`, gives a connection up after 60 s without any message, asks `isSignedIn` after every
3 failed connects in a row, and stays closed once the session ended.

## Public API

- `createRealtimeClient({ url, events, onEvent, onResync, onStatus, isSignedIn })`: `start()`, `stop()`
- `realtimeUrl(location, path)`: `wss://host/ws` (or `ws://` on plain HTTP)
- `RECONNECT_DELAYS_MS`, `SILENCE_LIMIT_MS`, `SESSION_CHECK_AFTER_FAILURES`
- Types `RealtimeClient`, `RealtimeClientOptions`, `RealtimeStatus`, `RealtimeSocket`, `RealtimeTimers`, `RealtimeLog`

## Tests

`bun nx test platform-realtime-web` (plain TypeScript, `bun test`): the client with a fake
socket and fake timers (`src/testing/fake-timers.ts`).
