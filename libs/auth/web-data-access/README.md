# auth-web-data-access

The browser's side of auth (spec §11.4): talks to `/api/auth`, runs the passkey ceremonies and
keeps the state of the session, the passkeys and the devices. No components, no texts.

## Purpose

- `AuthApi` calls Better Auth's passkey and session routes and Taube Bot's own routes (setup
  status, devices, passkey removal) and checks every answer against `@taube-bot/auth/contracts`.
- `PasskeyCeremonies` lets `@simplewebauthn/browser` and the authenticator answer the server's
  options; dismissed prompts and known failures become `auth-client.*` codes.
- Signal stores hold what pages show. A second call while one runs is ignored.

## Public API (`src/index.ts`)

`SessionStore`, `PasskeysStore`, `DevicesStore`, `AuthApi`, `PasskeyCeremonies`,
`unauthorizedInterceptor`, `AUTH_CLIENT_ERROR`, `WEBAUTHN_BROWSER` (the token specs replace).

## Tests

`bun nx test auth-web-data-access` runs Vitest specs next to the code with fake `AuthApi` and
`PasskeyCeremonies` objects. The browser flows are covered in `apps/web-e2e`.
