# @taube-bot/audit/contracts

## Purpose

Schemas, limits and error codes of the audit (spec §6): append-only events with strict payloads per event type, and the paged list the app reads.

## Public API

- `AuditEventInput`, `AuditEvent`, `AuditRecord`, `UnreadableAuditEvent`: an event as appended, as stored (with ID and UTC time), and a stored row that no current schema reads (type `unknown`).
- `AuditActor`, `AuditLink`, `AuditEventId`, `AuditPayload<Type>`: actor, jump target and payload types.
- `AUDIT_EVENT_TYPE`, `AuditEventType`, `USER_ACTOR`: event types and the only actor that is not an agent.
- `AuditListQuery`, `AuditPage`, `AUDIT_PAGE_SIZE`: query and page of `GET /api/audit`.
- `AuditedVaultRules`, `VaultRunId`, `VaultQuery`: payload parts that the vault domain fills.
- `VaultRefusal`, event type `refused`: refused `ta vault get/create/update` calls of one turn, identical ones collapsed with a count.
- `AUDIT_LIMITS`, `COMMAND_TOO_LONG`: size caps; an event over a cap is refused whole.
- `AUDIT_ERROR`, `AuditErrorCode`: error catalog.

## Tests

No specs of its own: the schemas are exercised by the specs of `audit-server-domain` (`bun nx test audit-server-domain`).
