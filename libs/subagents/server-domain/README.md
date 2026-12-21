# Sub-agent observation

## Purpose

Observe Taube sessions owned by running agents. Keep scope, parentage, prompt and result across restarts.

## Public API

`openSubagents` supplies connect, disconnect, list, summary, header and stop. The caller implements the activity, queue feedback and current chat chain ports.

## Tests

`bun nx test subagents-server-domain` checks attribution, timeout, failure, container loss and duplicate snapshots.
