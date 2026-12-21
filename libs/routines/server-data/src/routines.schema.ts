import { sqliteTable, text, index, integer } from 'drizzle-orm/sqlite-core';
import type { AgentId } from '@taube-bot/shared/contracts';
export const routines = sqliteTable(
  'routines',
  {
    id: text('id').primaryKey(),
    agentId: text('agent_id').$type<AgentId>().notNull(),
    name: text('name').notNull(),
    schedule: text('schedule').notNull(),
    prompt: text('prompt').notNull(),
    timezone: text('timezone').notNull(),
    enabled: integer('enabled', { mode: 'boolean' }).notNull(),
    notify: text('notify', { enum: ['always', 'on-error', 'never'] }).notNull(),
    catchUp: text('catch_up', { enum: ['skip', 'once'] }).notNull(),
    nextRun: text('next_run'),
    lastRun: text('last_run'),
    lastStatus: text('last_status'),
  },
  (t) => [index('routines_due').on(t.nextRun), index('routines_agent').on(t.agentId)],
);
export const runs = sqliteTable(
  'routine_runs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    routineId: text('routine_id')
      .notNull()
      .references(() => routines.id, { onDelete: 'cascade' }),
    requestId: text('request_id').unique(),
    at: text('at').notNull(),
    status: text('status').notNull(),
    result: text('result').notNull().default(''),
  },
  (t) => [index('routine_history').on(t.routineId, t.id)],
);
