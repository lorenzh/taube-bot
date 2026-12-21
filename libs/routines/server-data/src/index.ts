import { and, desc, eq, isNotNull, lt, ne } from 'drizzle-orm';
import type { Database } from '@taube-bot/platform/db';
import type { AgentId } from '@taube-bot/shared/contracts';
import { routines as table, runs } from './routines.schema';

type Row = typeof table.$inferSelect;
const HISTORY = 50;

function writers(db: Database) {
  function save(row: Row) {
    db.insert(table).values(row).onConflictDoUpdate({ target: table.id, set: row }).run();
  }
  function record(row: Row, at: string, status: string, requestId?: string) {
    save({ ...row, lastRun: at, lastStatus: status });
    db.insert(runs).values({ routineId: row.id, at, status, requestId }).run();
    const own = eq(runs.routineId, row.id);
    const oldest = db
      .select()
      .from(runs)
      .where(own)
      .orderBy(desc(runs.id))
      .limit(1)
      .offset(HISTORY - 1)
      .get();
    if (oldest)
      db.delete(runs)
        .where(and(own, lt(runs.id, oldest.id), ne(runs.status, 'running')))
        .run();
  }
  return { save, record };
}
export function repository(db: Database) {
  return {
    ...writers(db),
    ...historyQueries(db),
    transaction: <T>(fn: () => T) => db.transaction(fn),
    inOtherZone: (zone: string) => db.select().from(table).where(ne(table.timezone, zone)).all(),
    list: (agent: AgentId) => db.select().from(table).where(eq(table.agentId, agent)).all(),
    first: () =>
      db
        .select()
        .from(table)
        .where(isNotNull(table.nextRun))
        .orderBy(table.nextRun, table.id)
        .get(),
    remove: (id: string) => db.delete(table).where(eq(table.id, id)).run(),
    clear: (agent: AgentId) => db.delete(table).where(eq(table.agentId, agent)).run(),
  };
}
function historyQueries(db: Database) {
  return {
    pending: () =>
      db.select({ requestId: runs.requestId }).from(runs).where(eq(runs.status, 'running')).all(),
    running: (id: string) =>
      db
        .select()
        .from(runs)
        .where(and(eq(runs.routineId, id), eq(runs.status, 'running')))
        .get(),
    lookup: (request: string) =>
      db
        .select({ row: table, run: runs })
        .from(runs)
        .innerJoin(table, eq(table.id, runs.routineId))
        .where(eq(runs.requestId, request))
        .get(),
    complete: (id: number, status: string, result: string) =>
      db.update(runs).set({ status, result }).where(eq(runs.id, id)).run(),
    history: (id: string) =>
      db
        .select({ at: runs.at, result: runs.result, status: runs.status })
        .from(runs)
        .where(eq(runs.routineId, id))
        .orderBy(desc(runs.id))
        .limit(HISTORY)
        .all(),
  };
}
