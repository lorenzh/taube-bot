# @taube-bot/chat/server-domain

## Purpose

The chat of a main agent (spec §9.4): session chain, pause, resume or fresh session, the turn flow with deltas and idempotent saving, stop with status "abgebrochen" and backend switch.

## Public API

`readLiveActivity(agentId)` projects up to 30 calls from the running answer reader. Stopping the reader clears the view. Only recognized command names and operations are shown, with the tool kind as fallback. Taube reports tool titles and status changes, without shell stdout or stderr. The existing chat delta stream carries the agent response.

`systemLine` persists and publishes a server notice. `proposalReport` inserts decision lines before the handover and acknowledges the reported IDs after a successful dispatch.

- `openChat({ db, ... })` and `createChatService(deps)` return a `ChatService`.
- `ChatService`: `send`, `discard`, `stop`, `startNewSession`, `retry` (a failed container start), `onContainerStatus` (publishes `chat.container`), `page`, `message`, `state`, `onRuntimeEffect` (runs `runNextTurn` and `abortRunningTurn` of the container control), `reconcile` (restart reconcile of spec §2.4: follows the runs of `sent` entries, never dispatches to an unconfirmed run), `runsOfEntry` and `onAgentDeleted`.
- `ChatDependencies`, `ChatPorts`, `ChatEffect`, `SendError`, `DiscardError`: ports and error types.
- A follow-up goes to a Taube session only after its previous run is confirmed ended; otherwise the turn opens a new session with handover and a notice (spec §10.2). A dispatch whose receipt was lost is replayed once with the same request ID first; if a run may still exist after that, the turn fails with `chat.dispatch-uncertain` instead.
- `onAgentDeleted` runs first among the delete hooks: the chat then refuses messages (`chat.agent-deleting`) and runs no turn.

ChatPorts.onAnswer reports completed chat turns and expired logins to the application.

Pages, single-message reads and realtime events include section titles and previous message IDs at each boundary. Model history stays scoped to one conversation.

`sessions`, `renameSession` and `deleteSession` operate on a single agent. Delete refuses waiting or sent work and calls `onSessionDelete` in the same transaction. Deleting a conversation removes chat records, messages and runs. It does not erase the workspace, queue records, backups or external backend data. New conversations start without prior messages. Explicit continuation works across pauses on the same backend. Routines are read-only. A failed native resume retries with a bounded handover drawn only from the selected conversation.

`openMemoryStore` provides owner commands, agent tools and prompt candidates. Agent-specific facts override global keys. Approvals and restores require the expected revision. Session removal can detach confirmed facts or erase them with their revisions. `suppression(agent)` builds a predicate for one recall operation. It omits summaries and excerpts containing normalized whole values of obsolete or removed facts and unapproved proposals unless an effective active fact explicitly has the same value.

`openContext` coordinates summary generation, guarded archive search, automatic prompt blocks and retained inspections. The chat accepts it through the optional `context` port.

## Tests

`bun nx test chat-server-domain`: turns, handover, abort and stop, state, the hard rule, receipt replay, broken turns and deletes, the restart (`restartChat` opens a second chat on the same database; `chat-restart-lookup.spec.ts` covers the request lookup and a reconcile that breaks), with a fake Taube (request ID replay and conflicts included), the real runtime transition and a migrated temp database.

`bun nx integration chat-server-domain` (`src/integration/*.integration.spec.ts`, spec §13): the chat and the restart reconcile against the real Taube CLI with `taube-test-acp` (`@taube-bot/platform/taube-testing`; `setupRealChat` and `restartRealChat`), and `fake-parity.integration.spec.ts`, which runs each Taube behaviour the chat relies on against the fake and the real CLI and requires the same answer.

`latestChain(agentId, parent)` resolves the original parent chain or falls back to the current chain for sub-agent attribution. The optional `subagentHeader` port supplies bounded summary lines before the handover.
