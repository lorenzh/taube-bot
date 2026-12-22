import type { Backend } from '@taube-bot/agents/contracts';
import type { AgentId, RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * The chat sessions of an agent (spec §9.4) are independently resumable.
 * The agent is referred to by its ID only: no foreign key between
 * domains. Times are UTC ISO strings.
 */
export const chatSessions = sqliteTable(
  'chat_sessions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    withoutMemory: integer('without_memory', { mode: 'boolean' }).notNull().default(false),
    agentId: text('agent_id').$type<AgentId>().notNull(),
    /** The backend the session started with; another one forces a new session (spec §9.4). */
    backend: text('backend').$type<Backend>().notNull(),
    routineRequestId: text('routine_request_id').$type<RequestId>(),
    startedAt: text('started_at').notNull(),
    /** Optional user-specified session title. */
    title: text('title'),
    closedAt: text('closed_at'),
  },
  (table) => [index('chat_sessions_agent_idx').on(table.agentId, table.id)],
);

/**
 * The chain of Taube runs of a session (spec §9.4): every turn is one run, and the next
 * follow-up names the latest. A row is written before the dispatch, so after a restart a run
 * without a Taube session ID is still found by its request ID (spec §2.4).
 */
export const chatRuns = sqliteTable(
  'chat_runs',
  {
    seq: integer('seq').primaryKey({ autoIncrement: true }),
    chatSessionId: integer('chat_session_id')
      .notNull()
      .references(() => chatSessions.id, { onDelete: 'cascade' }),
    agentId: text('agent_id').$type<AgentId>().notNull(),
    /** The queue entry whose turn the run is. */
    queueRequestId: text('queue_request_id').$type<RequestId>().notNull(),
    /** Taube's `--request-id`: the entry's ID, or a new one for the retry in a new session. */
    taubeRequestId: text('taube_request_id').$type<RequestId>().notNull().unique(),
    taubeSessionId: text('taube_session_id').$type<TaubeSessionId>().unique(),
    /** The container start the run belongs to; another start since then is a pause (E4). */
    startId: integer('start_id'),
    /** Whether Taube reported the run's end; only an ended run may be continued. */
    ended: integer('ended', { mode: 'boolean' }).notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('chat_runs_session_idx').on(table.chatSessionId, table.seq),
    index('chat_runs_queue_request_idx').on(table.queueRequestId),
  ],
);

export type ChatSessionRow = typeof chatSessions.$inferSelect;
export type ChatRunRow = typeof chatRuns.$inferSelect;
export type NewChatRunRow = Omit<typeof chatRuns.$inferInsert, 'seq'>;
