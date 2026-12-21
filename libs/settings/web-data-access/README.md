# @taube-bot/settings/web-data-access

## Purpose

Settings of this device in `localStorage` (spec §11.3): the design and the language. The inline script of `apps/web/src/index.html` reads the same key before Angular starts.

## Public API

- `ThemeStore`: signals `theme` and `dark`, method `setTheme(theme)`; keeps `<html>` in step with the design.
- `LanguageStore`: switches Transloco at once without a reload and keeps `<html lang>` in step.
- `THEMES` (`system`, `light`, `dark`), `Theme`: the designs.
- `DEVICE_SETTINGS_KEY` (`taube-bot.device.v1`): the storage key; change it together with the inline script.

## Tests

`bun nx test settings-web-data-access`: Vitest specs for the settings parsing and both stores.
