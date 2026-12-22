# @taube-bot/auth/server-api

## Purpose

Hono routes of `/api/auth` (spec §11.4): the own routes beside Better Auth's passkey endpoints, the session guard for other routes and the passkey rate limit.

## Public API

- `createAuthRoutes({ auth, clock, edgeSubnet })`: mounted at `AUTH_BASE_PATH`; everything outside the own routes goes to Better Auth. Answers carry `Cache-Control: no-store`; `/passkey/*` is rate limited (`PASSKEY_RATE_LIMIT`).
- `createReauthentication(auth, guard, clock)` provides session-protected `POST /options` and `POST /verify` routes for a fresh WebAuthn assertion. Its `fresh(sessionId)` checks the grant for an authenticated session. `authorized(headers)` checks both the session and the ten-minute grant.
- `requireSession(engine)`: middleware that answers `401 auth.unauthenticated` without a valid session cookie and sets `c.var.authSession` (`AuthEnv`).

| Method and path                 | Auth    | Answer                      |
| ------------------------------- | ------- | --------------------------- |
| `GET /api/auth/setup`           | none    | `SetupStatus`               |
| `GET /api/auth/devices`         | session | `Device[]`                  |
| `DELETE /api/auth/devices/:id`  | session | `204`; sign out one device  |
| `DELETE /api/auth/devices`      | session | `204`; sign out all         |
| `DELETE /api/auth/passkeys/:id` | session | `204`; never the last one   |
| `GET /api/auth/security-log`    | session | latest security log entries |

- Entry point `@taube-bot/auth/server-api/testing`: `createSoftAuthenticator`, `createBrowser`, `registerPasskey` and `signIn` sign in with a software passkey in tests of routes behind `requireSession`. Never import it in app code.

## Tests

`bun nx test auth-server-api`: route, session and hardening specs.
