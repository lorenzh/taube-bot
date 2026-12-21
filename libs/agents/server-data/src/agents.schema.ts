import { BACKENDS, WORKING_MODES } from '@taube-bot/agents/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Agents (spec §9.1). Times are UTC ISO strings. */
export const agents = sqliteTable('agents', {
  /** Immutable slug; folders, routines and vault assignments refer to it. */
  id: text('id').$type<AgentId>().primaryKey(),
  name: text('name').notNull(),
  backend: text('backend', { enum: BACKENDS }).notNull(),
  model: text('model'),
  effort: text('effort'),
  workingMode: text('working_mode', { enum: WORKING_MODES }).notNull(),
  /** `null`: the idle time of the server settings applies. */
  idleMinutes: integer('idle_minutes'),
  instruction: text('instruction').notNull(),
  setupScript: text('setup_script').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  lastActivityAt: text('last_activity_at'),
});

export type AgentRow = typeof agents.$inferSelect;
