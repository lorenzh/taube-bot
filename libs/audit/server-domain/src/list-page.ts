import type { AuditListQuery, AuditPage } from '@taube-bot/audit/contracts';
import type { AuditRepository } from '@taube-bot/audit/server-data';

const toDate = (iso: string | undefined): Date | undefined =>
  iso === undefined ? undefined : new Date(iso);

/** Reads one more event than the page holds to know whether another page follows. */
export function listPage(repository: AuditRepository, query: AuditListQuery): AuditPage {
  const rows = repository.list({
    agentId: query.agentId,
    type: query.type,
    vaultEntryId: query.vaultEntryId,
    from: toDate(query.from),
    to: toDate(query.to),
    beforeId: query.cursor === undefined ? undefined : Number(query.cursor),
    limit: query.limit + 1,
  });
  const events = rows.slice(0, query.limit);
  const last = events.at(-1);
  const hasMore = rows.length > query.limit && last !== undefined;
  return { events, nextCursor: hasMore ? String(last.id) : null };
}
