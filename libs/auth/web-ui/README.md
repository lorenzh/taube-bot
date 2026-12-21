# auth-web-ui

Dumb components for auth (spec §11.4): inputs and outputs only, no store, no API call. Texts come
from the keys `auth.*` that `auth-web-feature` registers as a Transloco scope.

## Purpose

- `LoginCard`: the passkey sign-in button and the reason of the last failure.
- `SetupForm`: setup token and passkey name (also used for a recovery token).
- `PasskeyAdd`, `PasskeyList`: add, rename and remove passkeys; the last one has no remove button.
- `DeviceList`: signed-in devices with "Abmelden" and "Alle abmelden".
- Name and token inputs have a length limit; longer input is refused with a hint, not cut
  (no `maxlength`, which would cut a paste silently).

## Public API

`LoginCard`, `SetupForm`, `PasskeyAdd`, `PasskeyList`, `DeviceList` and their view types
(`PasskeyView`, `DeviceView`, `SetupSubmission`, `PasskeyRename`).

## Tests

`bun nx test auth-web-ui` renders each component in a host with fake inputs and checks the
emitted outputs and the buttons that stay disabled.
