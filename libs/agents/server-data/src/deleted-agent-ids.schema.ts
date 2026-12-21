import type { AgentId } from '@taube-bot/shared/contracts';
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * IDs of deleted agents (spec §9.1). An ID is never given out again: chats, queue entries,
 * vault assignments and the audit keep it, and a new agent must not inherit any of them.
 */
export const deletedAgentIds = sqliteTable('deleted_agent_ids', {
  id: text('id').$type<AgentId>().primaryKey(),
  deletedAt: text('deleted_at').notNull(),
});

export type DeletedAgentIdRow = typeof deletedAgentIds.$inferSelect;
