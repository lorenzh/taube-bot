# @taube-bot/chat/server-domain

## Purpose

The chat of a main agent (spec §9.4): session chain, pause, resume or new session with handover, the turn flow with deltas and idempotent saving, stop with status "abgebrochen" and backend switch.

## Public API

- `openChat({ db, ... })` and `createChatService(deps)` return a `ChatService`.
- `ChatService`: `send`, `discard`, `stop`, `startNewSession`, `page`, `message`, `state`, `onRuntimeEffect` (runs `runNextTurn` and `abortRunningTurn` of the container control), `runsOfEntry` and `onAgentDeleted`.
- `ChatDependencies`, `ChatPorts`, `ChatEffect`, `SendError`, `DiscardError`: ports and error types.
- A follow-up goes to a Taube session only after its previous run is confirmed ended; otherwise the turn opens a new session with handover and a notice (spec §10.2).

## Tests

`bun nx test chat-server-domain`: turns, handover, abort and stop, state and the hard rule, with a fake Taube, the real runtime transition and a migrated temp database.
