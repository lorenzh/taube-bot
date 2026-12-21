# platform-realtime-contracts

## Purpose

The protocol of the app's WebSocket at `/ws` (spec §11.5), shared by server and app: the Zod
schemas of the server messages (`hello`, `resync`, `heartbeat`, `event`), the resume query
(`?stream=<id>&lastSeq=<n>`), the 30 s heartbeat, the close codes, the 64 KiB cap per
event message and the error codes.

## Public API

- `ServerMessage`, `HelloMessage`, `ResyncMessage`, `HeartbeatMessage`, `EventMessage`, `ResumeQuery`, `Seq`, `StreamId`
- `EventCatalog`, `EventType`, `RealtimeEvent`: payload schema per event type
- `REALTIME_PATH`, `HEARTBEAT_INTERVAL_MS`, `REALTIME_CLOSE`, `RESUME_PARAMS`, `MAX_EVENT_MESSAGE_BYTES`
- `REALTIME_ERROR` (texts in `libs/shared/i18n`)

## Tests

`bun nx test platform-realtime-contracts` checks the resume query (`messages.spec.ts`). The other schemas are tested where they reject input: the routes in `platform-realtime-server` and the client in `platform-realtime-web`.
