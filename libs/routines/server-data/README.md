# Routine storage

## Purpose

Store schedules and the last 50 occurrences per routine (§7). Retain the running marker even if the corresponding turn outlives the history window.

## Public API

`repository` provides synchronous reads including pending turn IDs, writes and a transaction wrapper for schedule advancement and enqueue. Deleting a schedule cascades to its history.

## Tests

Run `bun nx test routines-server-data` for migration coverage and `bun nx test routines-server-domain` for history retention.
