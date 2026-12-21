# @taube-bot/logins/server-data

## Purpose

Persist backend preferences, turn status, probe metadata and sealed Claude credentials in the migrated server database.

## Public API

`loginRecords(db)` exposes read, save and prefer. The sealed column contains ciphertext. There are no PTY transcripts or user codes in storage.

## Tests

`bun nx test logins-server-data` verifies that status updates preserve sealed bytes and are scoped by backend.
