import type { ProposalChange, ProposalDecision } from '@taube-bot/agents/contracts';
import { integer, sqliteTable, text, index } from 'drizzle-orm/sqlite-core';
export const proposals = sqliteTable(
  'proposals',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    change: text('change', { mode: 'json' }).$type<ProposalChange>().notNull(),
    createdAt: text('created_at').notNull(),
    decision: text('decision').$type<ProposalDecision>(),
    decidedAt: text('decided_at'),
    delivered: integer('delivered', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [index('pending_proposals').on(t.decision, t.id)],
);
export const globalFiles = sqliteTable('global_files', {
  id: integer('id').primaryKey(),
  instruction: text('instruction').notNull(),
  setupScript: text('setup_script').notNull(),
});
