# Nightly backups

## Purpose

Create a private SQLite snapshot and a file archive every day at 03:17 in the server time zone (§14.1).

## Public API

`backup(dataDir, now)` stages a snapshot under the backup directory, publishes a complete archive and rotates only managed archives after success. `startBackup` schedules a single job at a time and calls the failure handler. Its status covers the current server process.

## Tests

Run `bun nx test backup-server-domain` to restore into an empty directory, validate the database, test exclusions and retention and simulate a failed run with a manual clock.
