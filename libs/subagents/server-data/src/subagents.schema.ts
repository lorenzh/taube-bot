import { sqliteTable, text, integer, primaryKey, index } from 'drizzle-orm/sqlite-core';
import type { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';

export const subagents = sqliteTable(
  'subagents',
  {
    agentId: text('agent_id').$type<AgentId>().notNull(),
    id: text('taube_session_id').$type<TaubeSessionId>().notNull(),
    parentId: text('parent_id'),
    grandchild: integer('grandchild', { mode: 'boolean' }).notNull(),
    chatSessionId: integer('chat_session_id'),
    scope: text('taube_scope'),
    target: text('target').notNull(),
    model: text('model'),
    effort: text('effort'),
    requestId: text('request_id'),
    title: text('title').notNull(),
    prompt: text('prompt'),
    lastEvent: text('last_event').notNull(),
    status: text('status', {
      enum: ['queued', 'running', 'completed', 'failed', 'interrupted'],
    }).notNull(),
    startedAt: text('started_at').notNull(),
    endedAt: text('ended_at'),
    result: text('result'),
    reason: text('reason', { enum: ['timeout', 'user', 'container', 'stop-failed'] }),
  },
  (t) => [
    primaryKey({ columns: [t.agentId, t.id] }),
    index('subagents_agent_started').on(t.agentId, t.startedAt),
  ],
);
export type RecordRow = typeof subagents.$inferSelect;

// Taube may replay completed children in a later snapshot. Keep only the identity.
export const deletedSubagents = sqliteTable(
  'deleted_subagents',
  {
    agentId: text('agent_id').$type<AgentId>().notNull(),
    id: text('taube_session_id').$type<TaubeSessionId>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.agentId, t.id] })],
);
