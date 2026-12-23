import { chatSessions } from './chat-sessions.schema';
import type { Database } from '@taube-bot/platform/db';
import type { MemoryItem } from '@taube-bot/chat/contracts';
import { and, eq, desc, ne, sql, inArray, or } from 'drizzle-orm';
import { chatMessages } from './chat-messages.schema';
import { memories as m, memoryExclusions, memoryVersions as v } from './memory.schema';
import { searchMemories, type MemoryFilter, pinFits } from './memory-search';

export type MemoryRepository = ReturnType<typeof memoryRepository>;

function exclusions(db: Database) {
  return {
    removedValues(id: number) {
      return [
        ...db
          .select({
            scope: m.scope,
            sourceId: v.sourceId,
            text: sql<string>`json_extract(${v.data}, '$.text')`,
          })
          .from(m)
          .innerJoin(v, eq(v.id, m.id))
          .where(eq(m.id, id))
          .all(),
        ...db
          .select({ scope: m.author, sourceId: m.sourceId, text: m.text })
          .from(m)
          .where(and(eq(m.status, 'pending'), or(eq(m.id, id), eq(m.targetId, id))))
          .all(),
      ];
    },
    exclude(row: typeof memoryExclusions.$inferInsert) {
      db.insert(memoryExclusions).values(row).onConflictDoNothing().run();
    },
    excluded(agent: string) {
      return db
        .select()
        .from(memoryExclusions)
        .where(inArray(memoryExclusions.scope, ['@global', agent]))
        .all();
    },
  };
}

function deletion(db: Database) {
  const origins = (agent: string, session: number) =>
    db
      .select({ id: chatMessages.id })
      .from(chatMessages)
      .where(and(sql`${chatMessages.agentId}=${agent}`, eq(chatMessages.chatSessionId, session)));
  function linked(agent: string, session: number) {
    const ids = origins(agent, session);
    return or(
      inArray(m.sourceId, ids),
      inArray(m.id, db.select({ id: v.id }).from(v).where(inArray(v.sourceId, ids))),
    );
  }
  return {
    remove(id: number) {
      db.delete(m)
        .where(or(eq(m.id, id), eq(m.targetId, id)))
        .run();
    },
    countForSession(agent: string, session: number) {
      return (
        db
          .select({ n: sql<number>`count(*)` })
          .from(m)
          .where(and(linked(agent, session), ne(m.status, 'pending')))
          .get()?.n ?? 0
      );
    },
    affected: (agent: string, session: number) =>
      db.select({ id: m.id, status: m.status }).from(m).where(linked(agent, session)).all(),
    detach(agent: string, session: number) {
      const ids = origins(agent, session);
      db.update(v).set({ sourceId: null }).where(inArray(v.sourceId, ids)).run();
      db.update(m).set({ sourceId: null }).where(inArray(m.sourceId, ids)).run();
    },
  };
}

// Include older revisions for conflict detection but never expose their text to prompts.
// Pending suggestions have no snapshots.
function factValues(db: Database, agent: string) {
  const current = sql<number>`${m.status}='active' AND ${v.version}=${m.version}
 AND NOT EXISTS (SELECT 1 FROM memories local WHERE local.scope=${agent}
 AND local.status='active' AND local.normalized=${m.normalized} AND local.id!=${m.id})`;
  const versions = db
    .select({ sourceId: v.sourceId, text: sql<string>`json_extract(${v.data}, '$.text')`, current })
    .from(m)
    .innerJoin(v, eq(v.id, m.id))
    .where(and(inArray(m.scope, ['@global', agent]), ne(m.status, 'pending')))
    .all();
  // Only the proposing agent knows the text until approval, even for global proposals.
  const pending = db
    .select({ sourceId: m.sourceId, text: m.text, current: sql<number>`0` })
    .from(m)
    .where(and(eq(m.status, 'pending'), eq(m.author, agent)))
    .all();
  return [...versions, ...pending];
}

function revisions(db: Database) {
  return {
    history: (id: number, offset: number, limit: number) =>
      db
        .select()
        .from(v)
        .where(eq(v.id, id))
        .orderBy(desc(v.version))
        .limit(limit)
        .offset(offset)
        .all()
        .map((r) => ({ ...r.data, sourceId: r.sourceId })),
    version(id: number, version: number) {
      const r = db
        .select()
        .from(v)
        .where(and(eq(v.id, id), eq(v.version, version)))
        .get();
      return r ? { ...r.data, sourceId: r.sourceId } : undefined;
    },
    write(item: MemoryItem, normalized: string) {
      const { id, ...fields } = item;
      const data = { ...fields, normalized };
      const row = id
        ? db.update(m).set(data).where(eq(m.id, id)).returning().get()
        : db.insert(m).values(data).returning().get();
      if (!row) throw Error('Missing memory');
      const { sourceId, ...snapshot } = { ...item, id: row.id };
      if (item.status !== 'pending')
        db.insert(v).values({ id: row.id, version: item.version, sourceId, data: snapshot }).run();
      return { ...snapshot, sourceId };
    },
  };
}

export function memoryRepository(db: Database) {
  return {
    ...deletion(db),
    ...exclusions(db),
    factValues: (agent: string) => factValues(db, agent),
    ...revisions(db),
    transaction: <T>(fn: () => T) => db.transaction(fn),
    find: (id: number) => db.select().from(m).where(eq(m.id, id)).get(),
    conflict: (scope: string, normalized: string, id: number) =>
      !!db
        .select({ id: m.id })
        .from(m)
        .where(
          and(
            eq(m.scope, scope),
            eq(m.normalized, normalized),
            ne(m.id, id),
            eq(m.status, 'active'),
          ),
        )
        .get(),
    source(id: number) {
      return db
        .select({ agent: chatMessages.agentId })
        .from(chatMessages)
        .innerJoin(chatSessions, eq(chatMessages.chatSessionId, chatSessions.id))
        .where(and(eq(chatMessages.id, id), eq(chatSessions.withoutMemory, false)))
        .get()?.agent;
    },
    search: (input: MemoryFilter, limit: number) => searchMemories(db, input, limit),
    pinFits: (item: MemoryItem) => pinFits(db, item),
    pendingCount: (author: string) =>
      db
        .select({ n: sql<number>`count(*)` })
        .from(m)
        .where(and(eq(m.author, author), eq(m.status, 'pending')))
        .get()?.n ?? 0,
  };
}
