import { QUEUE_KINDS, QUEUE_STATUSES } from '@taube-bot/queue/contracts';
import type { AgentId, RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** `'a', 'b'` for an `IN` list; the values are constants of the contracts, never input. */
const sqlList = (values: readonly string[]) =>
  sql.raw(values.map((value) => `'${value}'`).join(', '));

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
    /** Taube run of a `sent` entry; `null` from the claim until the run is registered. */
    taubeSessionId: text('taube_session_id').$type<TaubeSessionId>(),
    dueAt: text('due_at').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    // FIFO per agent: the waiting entries of an agent in the order they fall due.
    index('queue_agent_status_due_idx').on(table.agentId, table.status, table.dueAt, table.seq),
    // At most one main-agent turn per agent (spec §2.3), also against a faulty caller.
    uniqueIndex('queue_one_sent_per_agent_idx')
      .on(table.agentId)
      .where(sql`${table.status} = 'sent'`),
    // The count of `subagent` entries per agent and hour (spec §2.3).
    index('queue_agent_kind_created_idx').on(table.agentId, table.kind, table.createdAt),
    index('queue_status_idx').on(table.status),
    index('queue_taube_session_idx').on(table.taubeSessionId),
    check('queue_kind_check', sql`${table.kind} IN (${sqlList(QUEUE_KINDS)})`),
    check('queue_status_check', sql`${table.status} IN (${sqlList(QUEUE_STATUSES)})`),
    check(
      'queue_feedback_session_check',
      sql`${table.feedbackSession} IS NULL OR ${table.kind} = 'subagent'`,
    ),
  ],
);

export type QueueRow = typeof queue.$inferSelect;
export type NewQueueRow = Omit<typeof queue.$inferInsert, 'seq'>;
