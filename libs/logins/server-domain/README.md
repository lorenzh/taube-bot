# @taube-bot/logins/server-domain

## Purpose

Run one time-limited login per backend through the launcher and probe advertised session modes and models.

## Public API

`openLogins(options)` exposes command, list, token, targets, grokMode, modeMissing, turn and check. Only list is intended for the app API. The server supplies the vault cipher binding, launcher, clock, warning and instruction refresh callbacks.

## Tests

`bun nx test logins-server-domain` covers synthetic transcripts, PTY isolation, cancellation, timeout, mode checks, secret handling and auth status. No provider account is needed.
