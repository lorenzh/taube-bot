# auth-web-feature

Smart parts of auth (spec §11.4): pages, settings sections, guards and the German and English
texts. It connects `auth-web-data-access` to `auth-web-ui`.

## Purpose

- Pages `/login` and `/setup` (`authRoutes`). `/setup` takes the first owner's token and a
  recovery token from `taube-bot-admin setup-token`; `/login` links to it.
- `PasskeySettings` and `DeviceSettings` for the settings page.
- Guards: `signedInGuard` sends signed-out devices to the setup (no passkey yet) or the login.
- `provideSignedOutRedirect` leads a device to the login when its session ends.
- The Transloco scope `auth` with all texts is in `src/i18n`; each page and section provides it.

## Public API (`src/index.ts`)

`authRoutes`, `signedInGuard`, `loginGuard`, `setupGuard`, `provideSignedOutRedirect`,
`PasskeySettings`, `DeviceSettings`.

## Tests

`bun nx test auth-web-feature` covers pages, sections and guards with fake API objects
(`src/testing.ts`). `bun nx e2e web-e2e` runs the flows in Chrome with a virtual authenticator.
