import type { Database } from '@taube-bot/platform/db';
import type { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { and, eq, desc, isNull } from 'drizzle-orm';
import { subagents as table, type RecordRow } from './subagents.schema';
export type { RecordRow };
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
    list: (agent: AgentId) =>
      db.select().from(table).where(eq(table.agentId, agent)).orderBy(desc(table.startedAt)).all(),
    active: () => db.select().from(table).where(isNull(table.endedAt)).all(),
  };
}
