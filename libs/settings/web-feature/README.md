# @taube-bot/settings/web-feature

## Purpose

The two areas of the settings page (spec §11.3, E72 to E76) and their German and English texts. It connects `settings-web-data-access` to `settings-web-ui`. The page itself, with the tabs and the account sections, is `apps/web/src/app/pages/settings.page.ts`.

## Public API

- `ThisDeviceSettings`: design, language, display time zone, date, time and number format with a live example, and the two chat options. These preferences are stored on this device. The section also offers installation when Chromium provides a prompt.
- `ServerSettings`: idle time, running containers and memory per container, from the server. Read-only without a connection; a change of another device shows up at once. Without the host memory the container fields are locked and the page says why.
- `provideSettingsTexts()`: the Transloco scope `settings`; each section and the page provide it.

The library is imported only from the lazy settings route, never from the initial bundle.

## Tests

`bun nx test settings-web-feature` renders both sections with a fake API and a fake socket (`src/testing.ts`).
