# @taube-bot/shared/util

## Purpose

Pure helpers for app and server: the format functions that every date and number goes through, and an exhaustiveness check.

## Public API

- `formatDate`, `formatTime`, `formatDateTime`, `formatNumber`, `formatRelative`: format with the user's `FormatSettings`; `DateInput`, `NumberOptions` are their types.
- `getSystemTimeZone()`, `resolveDisplayZone(settings)`: the IANA zone of this runtime, and the zone the formatters use according to the setting (`server`, `device` or an IANA name).
- `listTimeZones()`: the IANA zones a picker offers (the runtime's list plus `UTC`).
- `assertNever(value)`: the `never` check at the end of an exhaustive `switch`.

## Tests

`bun nx test shared-util`: specs for date, time, number and relative formats and the formatter cache.
