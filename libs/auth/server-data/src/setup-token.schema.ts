import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * The one open setup token (spec §11.4). Only its SHA-256 digest is stored; issuing a
 * new token replaces the row, using it deletes the row.
 */
export const authSetupToken = sqliteTable('auth_setup_token', {
  tokenHash: text('token_hash').primaryKey(),
  /** UTC, ISO 8601. */
  expiresAt: text('expires_at').notNull(),
});
