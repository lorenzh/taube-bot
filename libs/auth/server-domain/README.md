# @taube-bot/auth/server-domain

## Purpose

Logic of the auth domain (spec §11.4): Better Auth with the passkey plugin behind a small engine interface, single-use setup tokens, devices, passkey rules and the security log.

## Public API

- `createAuthDomain({ db, clock, publicOrigin, logger })` returns an `AuthDomain`: `engine`, `devices`, `passkeys`, `verification` (session-bound passkey challenges and ten-minute grants), `securityLog`, `isSetupRequired()`, `announceSetupToken()`.
- `issueSetupToken({ db, clock })`: a new setup token, valid 30 min, recorded in the security log.
- `AuthEngine`, `AuthenticatedSession`: what the routes need from Better Auth.
- `Devices`, `Passkeys` (removing a passkey ends its sessions, never the last one), `SecurityLog`, `IssuedSetupToken`: domain types.
- `AUTH_BASE_PATH`, `CLIENT_ADDRESS_HEADER`, `SESSION_EXPIRES_IN_S`, `SETUP_TOKEN_TTL_MS`: shared constants.

## Tests

`bun nx test auth-server-domain`. Test helpers sit in `src/testing/` (`createTestDatabase`, row inserts).
