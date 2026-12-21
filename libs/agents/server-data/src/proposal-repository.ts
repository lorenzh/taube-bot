import type { GlobalFiles, ProposalChange, ProposalDecision } from '@taube-bot/agents/contracts';
import type { Database } from '@taube-bot/platform/db';
import { eq, and, isNull, isNotNull, inArray } from 'drizzle-orm';
import { globalFiles, proposals as table } from './proposals.schema';

export function proposalRepository(db: Database) {
  const pending = isNull(table.decision);
  return {
    insert: (change: ProposalChange, createdAt: string) =>
      db.insert(table).values({ change, createdAt }).returning().get(),
    list: (offset: number) =>
      db.select().from(table).where(pending).orderBy(table.id).limit(20).offset(offset).all(),
    get: (id: number) =>
      db
        .select()
        .from(table)
        .where(and(eq(table.id, id), pending))
        .get(),
    close: (id: number, decision: ProposalDecision, decidedAt: string) =>
      db
        .update(table)
        .set({ decision, decidedAt })
        .where(and(eq(table.id, id), pending))
        .returning()
        .get(),
    reports: () =>
      db
        .select()
        .from(table)
        .where(and(isNotNull(table.decision), eq(table.delivered, false)))
        .orderBy(table.decidedAt, table.id)
        .all(),
    delivered: (ids: number[]) =>
      db.update(table).set({ delivered: true }).where(inArray(table.id, ids)).run(),
    ...filesRepository(db),
  };
}
function filesRepository(db: Database) {
  return {
    globals: (): GlobalFiles => {
      const row = db.select().from(globalFiles).where(eq(globalFiles.id, 1)).get();
      return { instruction: row?.instruction ?? '', setupScript: row?.setupScript ?? '' };
    },
    save: (files: GlobalFiles) =>
      db
        .insert(globalFiles)
        .values({ id: 1, ...files })
        .onConflictDoUpdate({ target: globalFiles.id, set: files })
        .run(),
  };
}
