import type { AgentId, RequestId } from '@taube-bot/shared/contracts';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Queued session selections. A null value starts fresh while a session id pins the
 * conversation until the turn finishes.
 */
export const chatNewSessionRequests = sqliteTable('chat_new_session_requests', {
  requestId: text('request_id').$type<RequestId>().primaryKey(),
  withoutMemory: integer('without_memory', { mode: 'boolean' }).notNull().default(false),
  agentId: text('agent_id').$type<AgentId>().notNull(),
  chatSessionId: integer('chat_session_id'),
  createdAt: text('created_at').notNull(),
});
