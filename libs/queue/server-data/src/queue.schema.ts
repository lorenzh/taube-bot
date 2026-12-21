import { QUEUE_KINDS, QUEUE_STATUSES } from '@taube-bot/queue/contracts';
import type { AgentId, RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Queue of main-agent turns (spec §2.3). The agent is referred to by its ID only: no
 * foreign key between domains. Times are UTC ISO strings, so they sort as text.
 */
export const queue = sqliteTable(
  'queue',
  {
    /** Insertion order; breaks ties between entries due at the same time. */
    seq: integer('seq').primaryKey({ autoIncrement: true }),
    /** The entry's ID, sent to Taube as `--request-id` (spec §2.4, §10.2). */
    requestId: text('request_id').$type<RequestId>().notNull().unique(),
    agentId: text('agent_id').$type<AgentId>().notNull(),
    kind: text('kind', { enum: QUEUE_KINDS }).notNull(),
    content: text('content').notNull(),
    status: text('status', { enum: QUEUE_STATUSES }).notNull(),
    /** Chat chain or routine session a `subagent` entry reports to; `null` for other kinds. */
    feedbackSession: text('feedback_session'),
    taubeSessionId: text('taube_session_id').$type<TaubeSessionId>(),
    dueAt: text('due_at').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    // FIFO per agent: the waiting entries of an agent in the order they fall due.
    index('queue_agent_status_due_idx').on(table.agentId, table.status, table.dueAt, table.seq),
    index('queue_taube_session_idx').on(table.taubeSessionId),
  ],
);

export type QueueRow = typeof queue.$inferSelect;
export type NewQueueRow = Omit<typeof queue.$inferInsert, 'seq'>;
