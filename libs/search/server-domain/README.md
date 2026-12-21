# Chat search

## Purpose

Search messages, tool titles and sub-agent result excerpts, including archived conversations.

## Public API

search returns 25 ranked results per page. context loads a read-only conversation around the selected hit. FTS5 triggers mirror message and result writes. Tool output and internal notices stay outside the index.

## Tests

Run
NX 1 task: 1 succeeded

Re-run with --output-style=static to inline logs.

Run duration: 119ms
Cache: 0/1 hit (0%)
Critical path: 80ms (1 task)
Recoverable time: <1ms and the search browser scenario.
