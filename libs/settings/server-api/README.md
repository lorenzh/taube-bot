# @taube-bot/settings/server-api

## Purpose

The routes of the server settings (spec §11.3). Every device of the logged-in user reads and changes the same settings; agents never see these routes.

## Public API

- `createSettingsRoutes({ settings, guard })` returns a Hono app; `guard` is the session check (`requireSession`).
- `SETTINGS_API_PATH` (`/api/settings`): where the app API mounts it.

| Method and path              | Auth    | Answer                                                                                                                                                                                                                   |
| ---------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/settings/server`   | session | `ServerSettingsView`                                                                                                                                                                                                     |
| `PATCH /api/settings/server` | session | the new `ServerSettingsView`; `400` `shared.invalid-input` (also for an unknown field), `413` for a body over 1 KiB, `409` `runtime.memory-over-budget`, `503` `settings.host-unavailable`, `500` `settings.save-failed` |

## Tests

`bun nx test settings-server-api`: `settings-routes.spec.ts` on a real service and an in-memory database.
