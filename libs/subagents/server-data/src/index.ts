import type { Database } from '@taube-bot/platform/db';
import type { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { and, eq, desc, isNull, isNotNull, or, gt, gte } from 'drizzle-orm';
import { subagents as table, type RecordRow } from './subagents.schema';
export type { RecordRow };
const PAGE_SIZE = 50;
function filter(status: string, since: string) {
  if (status === 'visible') return or(isNull(table.endedAt), gte(table.endedAt, since));
  if (status === 'running') return isNull(table.endedAt);
  if (status === 'finished') return isNotNull(table.endedAt);
  return or(isNull(table.endedAt), gte(table.startedAt, since));
}
export function openRecords(db: Database) {
  return {
    get: (agent: AgentId, id: TaubeSessionId) =>
      db
        .select()
        .from(table)
        .where(and(eq(table.agentId, agent), eq(table.id, id)))
        .get(),
    save: (row: RecordRow) =>
      db
        .insert(table)
        .values(row)
        .onConflictDoUpdate({ target: [table.agentId, table.id], set: row })
        .run(),
    page: (agent: AgentId, offset: number, status = 'all', since = '') =>
      db
        .select()
        .from(table)
        .where(and(eq(table.agentId, agent), filter(status, since)))
        .orderBy(desc(isNull(table.endedAt)), desc(table.startedAt), desc(table.id))
        .limit(PAGE_SIZE)
        .offset(offset)
        .all(),
    list: (agent: AgentId) =>
      db.select().from(table).where(eq(table.agentId, agent)).orderBy(desc(table.startedAt)).all(),
    active: (agent?: AgentId) =>
      db
        .select()
        .from(table)
        .where(and(agent ? eq(table.agentId, agent) : undefined, isNull(table.endedAt)))
        .all(),
    header: (agent: AgentId, since: string) =>
      db
        .select({ id: table.id, status: table.status, endedAt: table.endedAt })
        .from(table)
        .where(and(eq(table.agentId, agent), or(isNull(table.endedAt), gt(table.endedAt, since))))
        .orderBy(desc(isNull(table.endedAt)), desc(table.endedAt))
        .all(),
  };
}
