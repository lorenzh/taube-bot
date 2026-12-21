import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Secret with which Better Auth signs its cookies, created on the first start. It sits
 * beside the sessions it protects; the auth tables stay in the server (spec §8.5).
 */
export const authSecret = sqliteTable('auth_secret', {
  id: text('id').primaryKey(),
  secret: text('secret').notNull(),
});
