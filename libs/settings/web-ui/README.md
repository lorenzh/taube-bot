# @taube-bot/settings/web-ui

## Purpose

Dumb components of the settings page (spec §11.3, E75): inputs and outputs only, no store, no API call. The texts come from the keys `settings.*` that `settings-web-feature` registers as a Transloco scope.

## Public API

- `AreaTabs`, `SettingsArea`: tabs to switch between the areas "This device" and "Server" of one page.
- `SwitchRow`: a setting that is on or off, a native checkbox with the role `switch`.
- `NumberRow`: a whole number in a range (idle time, containers); sends it when the field is left, and refuses a value outside the range with a hint instead of clamping it.

## Tests

`bun nx test settings-web-ui` renders each component in a host with fake inputs and checks the emitted outputs.
