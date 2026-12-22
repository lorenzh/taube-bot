# @taube-bot/auth/server-data

## Purpose

Drizzle tables and repositories of the auth domain (spec §11.4): Better Auth's tables, the setup token, the security log and the signing secret.

## Public API

- `betterAuthSchema`, `AUTH_TABLES`, `BETTER_AUTH_SCHEMA_OPTIONS`, `PASSKEY_SCHEMA_OPTIONS`: Better Auth's generated schema and the options that shape it.
- `loadAuthSecret(db, generate)`: the cookie secret, created on the first start.
- `ensureOwnerRow`: the single owner row, safe against two first registrations at once.
- `createPasskeyRepository`, `createSessionRepository`, `createSetupTokenRepository`, `createSecurityLogRepository`: data access; the setup token is stored as a SHA-256 digest.
- `PasskeyRepository.credential` loads a verification key. `advanceCounter` saves the verified counter only if the stored key and counter still match.
- `pruneVerificationRows`: drops expired passkey challenges.

## Tests

No specs of its own: the repositories run in the specs of `auth-server-domain` and `auth-server-api` on a migrated in-memory database.
