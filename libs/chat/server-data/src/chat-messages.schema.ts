import { CHAT_MESSAGE_STATUSES, CHAT_ROLES, type ChatTool } from '@taube-bot/chat/contracts';
import type { QueueKind } from '@taube-bot/queue/contracts';
import type { TurnAbortReason } from '@taube-bot/runtime/contracts';
import type { AgentId, RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { chatSessions } from './chat-sessions.schema';

/** `'a', 'b'` for an `IN` list; the values are constants of the contracts, never input. */
const sqlList = (values: readonly string[]) =>
  sql.raw(values.map((value) => `'${value}'`).join(', '));

/**
 * The endless chat of every agent (spec §9.4). Deltas are never stored, only finished
 * messages. Saving is idempotent: a turn's prompt and answer exist once per queue entry, an
 * answer once per Taube session ID and turn number, and a notice once per entry and code.
 */
export const chatMessages = sqliteTable(
  'chat_messages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    agentId: text('agent_id').$type<AgentId>().notNull(),
    chatSessionId: integer('chat_session_id')
      .notNull()
      .references(() => chatSessions.id, { onDelete: 'cascade' }),
    role: text('role', { enum: CHAT_ROLES }).notNull(),
    kind: text('kind').$type<QueueKind>(),
    requestId: text('request_id').$type<RequestId>().notNull(),
    text: text('text').notNull(),
    status: text('status', { enum: CHAT_MESSAGE_STATUSES }).notNull(),
    abortReason: text('abort_reason').$type<TurnAbortReason>(),
    errorCode: text('error_code'),
    tools: text('tools', { mode: 'json' }).$type<ChatTool[]>().notNull(),
    omittedTools: integer('omitted_tools').notNull(),
    taubeSessionId: text('taube_session_id').$type<TaubeSessionId>(),
    turnNumber: integer('turn_number'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('chat_messages_agent_idx').on(table.agentId, table.id),
    index('chat_messages_session_idx').on(table.chatSessionId, table.id),
    uniqueIndex('chat_messages_request_role_idx')
      .on(table.requestId, table.role)
      .where(sql`${table.role} <> 'notice'`),
    // A turn may carry several notices, such as a failed continue and a refused stop.
    uniqueIndex('chat_messages_notice_idx')
      .on(table.requestId, table.errorCode)
      .where(sql`${table.role} = 'notice'`),
    uniqueIndex('chat_messages_turn_idx').on(table.taubeSessionId, table.turnNumber),
    check('chat_messages_role_check', sql`${table.role} IN (${sqlList(CHAT_ROLES)})`),
    check(
      'chat_messages_status_check',
      sql`${table.status} IN (${sqlList(CHAT_MESSAGE_STATUSES)})`,
    ),
  ],
);

export type ChatMessageRow = typeof chatMessages.$inferSelect;
export type NewChatMessageRow = Omit<typeof chatMessages.$inferInsert, 'id'>;
