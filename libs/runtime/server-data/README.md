# @taube-bot/runtime/server-data

## Purpose

Drizzle table and repository of the container control (spec §2, §8.2): per agent the last status, last activity, start ID, container ID and the SHA-256 of the agent API token. The agent is referred to by its ID only: there is no foreign key between domains. Times are UTC ISO strings.

## Public API

- `runtimeContainers`, `RuntimeContainerRow`: the `runtime_containers` table.
- `createRuntimeRepository(db)`, `RuntimeRepository`: `find`, `list`, `saveStatus`, `saveStart`, `saveTokenHash` (`null` revokes), `findByTokenHash`, `remove`.

## Tests

`bun nx test runtime-server-data`: `runtime-repository.spec.ts` on a migrated test database.
