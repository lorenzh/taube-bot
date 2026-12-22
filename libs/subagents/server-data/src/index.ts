import type { Database } from '@taube-bot/platform/db';
import type { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { and, eq, desc, isNull, isNotNull, or, gt, gte } from 'drizzle-orm';
import { deletedSubagents, subagents as table, type RecordRow } from './subagents.schema';
export type { RecordRow };
const PAGE_SIZE = 50;
function filter(status: string, since: string) {
  if (status === 'visible') return or(isNull(table.endedAt), gte(table.endedAt, since));
  if (status === 'running') return isNull(table.endedAt);
  if (status === 'finished') return isNotNull(table.endedAt);
  return or(isNull(table.endedAt), gte(table.startedAt, since));
}
function deletion(db: Database) {
  return {
    deleted: (agent: AgentId, id: TaubeSessionId) =>
      db
        .select()
        .from(deletedSubagents)
        .where(and(eq(deletedSubagents.agentId, agent), eq(deletedSubagents.id, id)))
        .get() !== undefined,
    deleteSession(agent: AgentId, session: number) {
      const match = and(eq(table.agentId, agent), eq(table.chatSessionId, session));
      return db.transaction((tx) => {
        if (
          tx
            .select({ id: table.id })
            .from(table)
            .where(and(match, isNull(table.endedAt)))
            .get()
        )
          return false;
        tx.insert(deletedSubagents)
          .select(tx.select({ agentId: table.agentId, id: table.id }).from(table).where(match))
          .run();
        tx.delete(table).where(match).run();
        return true;
      });
    },
  };
}
export function openRecords(db: Database) {
  return {
    ...deletion(db),
    ...queries(db),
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
  };
}
function queries(db: Database) {
  return {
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
    header: (agent: AgentId, since: string, session: number) =>
      db
        .select({ id: table.id, status: table.status, endedAt: table.endedAt })
        .from(table)
        .where(
          and(
            eq(table.agentId, agent),
            eq(table.chatSessionId, session),
            or(isNull(table.endedAt), gt(table.endedAt, since)),
          ),
        )
        .orderBy(desc(isNull(table.endedAt)), desc(table.endedAt))
        .all(),
  };
}
