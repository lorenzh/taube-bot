import { AgentId, VaultEntryId } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { AuditRecord } from './audit-event';
import { AUDIT_EVENT_TYPE } from './event-types.constants';

export const AUDIT_PAGE_SIZE = { default: 50, max: 200 } as const;

export const AuditEventType = z.enum(Object.values(AUDIT_EVENT_TYPE));
export type AuditEventType = z.infer<typeof AuditEventType>;

/** A page ends at this event; the next page starts with the event before it. */
const Cursor = z.string().regex(/^[1-9]\d*$/, 'cursor must be an event ID');

/** Query of `GET /api/audit`. `from` is inclusive, `to` exclusive; both UTC. */
export const AuditListQuery = z.strictObject({
  agentId: AgentId.optional(),
  type: AuditEventType.optional(),
  vaultEntryId: VaultEntryId.optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  cursor: Cursor.optional(),
  limit: z.coerce.number().int().min(1).max(AUDIT_PAGE_SIZE.max).default(AUDIT_PAGE_SIZE.default),
});
export type AuditListQuery = z.infer<typeof AuditListQuery>;

/** Newest event first; `nextCursor` is `null` on the last page. Unreadable rows come as `unknown`. */
export const AuditPage = z.strictObject({
  events: z.array(AuditRecord),
  nextCursor: Cursor.nullable(),
});
export type AuditPage = z.infer<typeof AuditPage>;
