# @taube-bot/settings/server-data

## Purpose

Drizzle table and repository of the server settings (spec §11.3): one row with a fixed ID, absent until the first save. Database checks repeat the limits of the contracts (idle time 5–120 min, memory in 0.5 GiB steps from 1.5 GiB, at least 1 running container).

## Public API

- `serverSettings`, `ServerSettingsRow`: the `server_settings` table.
- `createServerSettingsRepository(db)`, `ServerSettingsRepository`: `read()`, and `save(values, updatedAt)`, which writes and counts the `revision` up in one statement.
- `@taube-bot/settings/server-data/testing`: `openMigratedTestDatabase()`, a database in memory with every checked-in migration.

## Tests

`bun nx test settings-server-data`: `server-settings-repository.spec.ts` on an in-memory database.
