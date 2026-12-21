# @taube-bot/settings/contracts

## Purpose

Schemas, constants and error codes of the server settings (spec §11.3): the change a device sends, the saved values with their revision, the host memory the page needs for the budget, and the payload of the realtime event `settings.changed`. The value rules (idle time 5–120 min, memory per container, `maxRunning`) are the ones of `@taube-bot/runtime/contracts`.

## Public API

- `ServerSettingsChange`: one to three fields of `idleMinutes`, `maxRunning`, `memoryPerContainerMib`; unknown fields are refused.
- `SavedServerSettings`, `ServerSettingsView`, `HostMemory`: the saved values with `revision` and `updatedAt`, and what `GET` and `PATCH` answer.
- `SettingsChanged`, `SETTINGS_CHANGED`: payload and name of the realtime event.
- `SERVER_SETTINGS_API` (`/api/settings/server`), `SERVER_SETTINGS_BODY_LIMIT_BYTES`.
- `suggestedTaubeSessions(memoryPerContainerMib)`: the Taube sessions per container the page suggests (spec §8.4).
- `SETTINGS_ERROR`, `SettingsErrorCode`: error catalog (texts in `libs/shared/i18n`).

## Tests

`bun nx test settings-contracts`: the limits of the change schema and the session suggestion.
