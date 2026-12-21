import type { ErrorCatalog, ErrorCode } from '@taube-bot/shared/contracts';

export const AUDIT_ERROR = {
  /** An event whose payload does not match its type; nothing was written. */
  invalidEvent: 'audit.invalid-event',
  /** A "changed" event names a secret field; secret values never reach the audit. */
  secretFieldChange: 'audit.secret-field-change',
} as const satisfies ErrorCatalog<'audit'>;

export type AuditErrorCode = ErrorCode<typeof AUDIT_ERROR>;
