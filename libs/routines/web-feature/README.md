# Routine management

## Purpose

The owner manages each agent's schedules in server settings and can inspect the most recent 50 runs. Edits use the server zone. The history follows the device's display preferences.

## Public API

The authenticated app loads `RoutinePage` at `/routines` and supplies `ROUTINE_FORMATS` from its device settings. The page uses the session API and keeps draft changes in memory. All schedule decisions belong to the server.

## Tests

`bun nx test routines-web-feature` covers time zones and status labels. The Playwright routine spec covers creation, schedule errors, pausing, editing, resuming, history and deletion.
