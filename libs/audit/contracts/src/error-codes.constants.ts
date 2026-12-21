import type { ErrorCatalog, ErrorCode } from '@taube-bot/shared/contracts';

export const AUDIT_ERROR = {
  /** An event whose payload does not match its type; nothing was written. */
  invalidEvent: 'audit.invalid-event',
} as const satisfies ErrorCatalog<'audit'>;

export type AuditErrorCode = ErrorCode<typeof AUDIT_ERROR>;
