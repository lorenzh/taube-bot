# @taube-bot/shared/contracts

## Purpose

Domain-free types and helpers for the contracts of every domain: branded IDs, `Result` and the shared format settings.

## Public API

- `brandedId(brand)`, `AgentId`, `TaubeSessionId`, `RequestId`, `VaultEntryId`: IDs that cannot be mixed up; only parsing produces one.
- `Result`, `ok()`, `err()`, `Ok`, `Err`: typed results with an error code instead of a thrown string.
- `ErrorCatalog`, `ErrorCode`: the type of a domain's error code object.
- `parseInput(schema, input)`: checks input from outside; a failure returns the code `SHARED_ERROR.invalidInput`.
- `FormatPreferences` (device), `FormatSettings` (preferences plus the server time zone), `Language`, `DateFormat`, `TimeFormat`, `NumberFormat`, `DisplayTimeZone`, `TimeZone`, their value lists (`LANGUAGES`, `DATE_FORMATS`, …) and `DEFAULT_FORMAT_PREFERENCES`.
- `SHARED_ERROR`, `SharedErrorCode`: error catalog.

## Tests

`bun nx test shared-contracts`: specs for the IDs and the format settings.
