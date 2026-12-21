import { sqliteTable, text, blob, integer } from 'drizzle-orm/sqlite-core';
export const logins = sqliteTable('backend_logins', {
  backend: text('backend').primaryKey(),
  sealed: blob('sealed', { mode: 'buffer' }),
  lastSuccess: text('last_success'),
  lastFailure: text('last_failure'),
  mode: text('mode'),
  preferred: integer('preferred', { mode: 'boolean' }).notNull().default(false),
  state: text('state', { enum: ['unknown', 'ready', 'expired', 'missing-mode', 'probe-failed'] })
    .notNull()
    .default('unknown'),
  modes: text('modes', { mode: 'json' }).$type<string[]>().notNull().default([]),
  models: text('models', { mode: 'json' }).$type<string[]>().notNull().default([]),
  efforts: text('efforts', { mode: 'json' }).$type<string[]>().notNull().default([]),
});
