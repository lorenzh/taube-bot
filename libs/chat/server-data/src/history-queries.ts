import { chatSections } from './chat-sections.schema';
import { SESSION_TITLE_MAX } from '@taube-bot/chat/contracts';
import type { Database } from '@taube-bot/platform/db';
import type { AgentId } from '@taube-bot/shared/contracts';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { chatSessions as sessions } from './chat-sessions.schema';
import { chatMessages as messages } from './chat-messages.schema';

const first = sql<string>`(select substr(m.text,1,${SESSION_TITLE_MAX}) from chat_messages m
 where m.chat_session_id=${sessions.id} order by (m.role='user') desc, m.id limit 1)`;

const title = sql<string>`coalesce(${sessions.title}, ${first}, '')`;

function sections(db: Database, agent: AgentId, ids: number[]) {
  if (!ids.length) return [];
  return db
    .select({
      id: messages.id,
      title,
      previousMessageId: chatSections.previousMessageId,
    })
    .from(chatSections)
    .innerJoin(messages, eq(messages.id, chatSections.messageId))
    .innerJoin(sessions, eq(messages.chatSessionId, sessions.id))
    .where(
      and(
        eq(messages.agentId, agent),
        eq(sessions.agentId, agent),
        inArray(chatSections.messageId, ids),
      ),
    )
    .all();
}

function summaries(db: Database, agentId: AgentId, offset: number, limit: number) {
  const last = sql<number>`max(${messages.id})`;
  return db
    .select({
      chatSessionId: sessions.id,
      backend: sessions.backend,
      routineRequestId: sessions.routineRequestId,
      title,
      sectionCount: sql<number>`count(${chatSections.messageId})`,
      updatedAt: sql<string>`max(${messages.createdAt})`,
      messageCount: sql<number>`count(*)`,
    })
    .from(sessions)
    .innerJoin(messages, eq(messages.chatSessionId, sessions.id))
    .leftJoin(chatSections, eq(chatSections.messageId, messages.id))
    .where(eq(sessions.agentId, agentId))
    .groupBy(sessions.id)
    .orderBy(desc(last))
    .limit(limit)
    .offset(offset)
    .all();
}

export type HistoryQueries = ReturnType<typeof historyQueries>;
export function historyQueries(db: Database) {
  const owned = (agent: AgentId, id: number) =>
    and(eq(sessions.agentId, agent), eq(sessions.id, id));
  return {
    sections: (agent: AgentId, ids: number[]) => sections(db, agent, ids),
    history: (agent: AgentId, offset: number, limit: number) => summaries(db, agent, offset, limit),
    session: (agent: AgentId, id: number) =>
      db.select().from(sessions).where(owned(agent, id)).get(),
    rename: (agent: AgentId, id: number, title: string) =>
      db.update(sessions).set({ title }).where(owned(agent, id)).returning().get() !== undefined,
    reopen: (agent: AgentId, id: number) =>
      db.update(sessions).set({ closedAt: null }).where(owned(agent, id)).run(),
    deleteSession: (agent: AgentId, id: number) =>
      db.delete(sessions).where(owned(agent, id)).run(),
  };
}
