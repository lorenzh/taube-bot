# @taube-bot/auth/contracts

## Purpose

Schemas and error codes of the auth domain (spec §11.4): the device list, the setup status and the security log.

## Public API

- `Device`: one signed-in device (a Better Auth session).
- `SetupStatus`: answer of `GET /api/auth/setup`.
- `SecurityLogEntry`, `SecurityEvent`, `SECURITY_EVENTS`: security log, kept apart from the audit.
- `AUTH_ERROR`, `AuthErrorCode`: error catalog.

## Tests

No specs of its own: the schemas are exercised by the specs of `auth-server-api` and `auth-server-domain`.
