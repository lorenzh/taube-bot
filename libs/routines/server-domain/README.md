# Routine scheduling

## Purpose

Run at most ten schedules per agent in the server time zone (§7). Five cron fields describe local wall time. The scheduler spaces dispatches by 30 seconds and rejects gaps below 15 minutes. At startup only the latest missed occurrence within two hours can run.

## Public API

`openRoutines` receives the clock, database and queue, completion lookup, wake and notification callbacks. Call `start` after chat reconciliation. Each scheduler tick repairs pending history for turns whose queue entry already ended. The synchronous command handler scopes all changes to one agent. `finish` closes the main turn or reports later feedback without closing the main turn twice. `close` cancels the timer.

The notification callback receives the original request ID when available so the app can open the corresponding conversation.

## Tests

Run `bun nx test routines-server-domain` for time changes, restart, overlap, history and isolation.
