# @taube-bot/queue/server-domain

## Purpose

The queue of main-agent turns (spec §2.3): enqueue messages, routine runs and sub-agent feedback, claim the next due entry and follow it to its end.

## Public API

- `openQueue({ db, clock })` returns a `QueueService`; `createQueueService` builds it from ports.
- `QueueService`: `enqueue`, `enqueueFeedback`, `claimNext` (takes one entry of an agent and sets it `sent` in one step), `attachSession`, `markDone`, `markFailed`, `discard`, `discardWaiting`, `discardDueFeedback`, and the finders `listWaiting`, `waitingPage` (the first entries and the count, for the chat state), `listSent`, `findByRequestId`, `findByTaubeSessionId`.
- `EnqueueInput`, `EnqueueError`, `FeedbackInput`, `FeedbackError`, `ClaimOptions`, `StatusResult`, `ChangeStatusError`: input and error types.
- Feedback of sub-agents that end within the 30 s of a pending entry is bundled into it; a bundle that grows past the content limit ends with a marker line.

## Tests

`bun nx test queue-server-domain`: specs for the service, discarding, the content limit and sub-agent feedback.
