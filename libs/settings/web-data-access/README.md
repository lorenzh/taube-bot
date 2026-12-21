# @taube-bot/settings/web-data-access

## Purpose

Settings of this device in `localStorage` (spec §11.3): design, language, display time zone, date, time and number format, and the chat options. The script `apps/web/public/theme-init.js` (loaded by `index.html`, no inline script because of the Content Security Policy) reads the same key before Angular starts. The server settings live in the second entry `@taube-bot/settings/web-data-access/server`.

## Public API

- `AppInstallStore`: captures Chromium’s single-use installation offer at bootstrap. The device settings read `available` and `failed` and call `install()` on a click.
- `DeviceSettingsStore`: signal `settings` (`DeviceSettings`, every field valid) and `update(change)`; a read API for other features, e.g. the chat reads `enterSends` and `toolCallsCollapsed` here.
- `ThemeStore`, `LanguageStore`, `THEMES`, `Theme`: design and language, kept in step with `<html>`.
- `DEVICE_SETTINGS_KEY` (`taube-bot.device.v1`): the storage key, versioned; change it together with `theme-init.js`.
- Entry `/formats`: `FormatSettingsStore`, signal `settings`, the `FormatSettings` for the format functions of `shared/util`. It is separate because the format functions bring date-fns, about 70 kB, which the initial bundle must not carry.
- Entry `/server`: `ServerSettingsStore`, `ServerSettingsLive`, `ServerSettingsApi`, `SETTINGS_SESSION_CHECK`. A separate entry, so the lazy settings route carries it and the initial bundle does not.

PushSettings in the server entry point synchronizes subscriptions and display preferences with the authenticated push API.

## Tests

`bun nx test settings-web-data-access`: Vitest specs for the parsing, the stores, the API client and the live connection (fake socket).
