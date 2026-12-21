# @taube-bot/platform/db

## Purpose

SQLite access on `bun:sqlite` with Drizzle, and the migration runner. Tables belong to the domains; this library only opens the file and applies migrations.

## Public API

- `openDatabase(file)`, `openMemoryDatabase()`, `Database`: open (and on the first start create) the database file, or a fresh in-memory one for tests.
- `runMigrations(db, options)`: backs up with `VACUUM INTO`, then applies all pending migrations in journal order in one transaction; a failure rolls back and returns as a result (`MigrationOutcome`, `MigrationReport`, `MigrationFailure`), so the server can report it on `/api/health`.
- `DB_ERROR`, `DbErrorCode`, `MIGRATION_STEP`: error catalog and failed steps.

## Tests

`bun nx test platform-db`: opening, migrating and migration failures.
