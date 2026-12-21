# @taube-bot/queue/contracts

## Purpose

Schemas, constants and error codes of the queue of main-agent turns (spec §2.3).

## Public API

- `QueueEntry`, `QueueKind`, `QueueStatus`, `FeedbackSession`: an entry as the API and the realtime events carry it.
- `QUEUE_KINDS` (`message`, `routine`, `subagent`), `QUEUE_STATUSES` (`waiting`, `sent`, `done`, `failed`, `discarded`).
- `STARTS_CONTAINER`: which kinds start a stopped container; a `subagent` entry never does.
- `SUBAGENT_FEEDBACK`, `QUEUE_CONTENT_MAX_BYTES`, `FEEDBACK_SESSION_MAX_LENGTH`: rules and limits of the entries.
- `QUEUE_ERROR`, `QueueErrorCode`: error catalog.

## Tests

`bun nx test queue-contracts`: `queue.constants.spec.ts`.
