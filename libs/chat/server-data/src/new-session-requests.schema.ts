import type { AgentId, RequestId } from '@taube-bot/shared/contracts';
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Queue entries sent with "Neu beginnen" (spec §9.4). Only the entry's own turn starts the new
 * session; messages that waited before it still continue the old one.
 */
export const chatNewSessionRequests = sqliteTable('chat_new_session_requests', {
  requestId: text('request_id').$type<RequestId>().primaryKey(),
  agentId: text('agent_id').$type<AgentId>().notNull(),
  createdAt: text('created_at').notNull(),
});
