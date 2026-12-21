import { SECURITY_EVENTS } from '@taube-bot/auth/contracts';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Security log (spec §11.4), separate from the audit of spec §6. Append only. */
export const authSecurityLog = sqliteTable(
  'auth_security_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** UTC, ISO 8601. */
    at: text('at').notNull(),
    event: text('event', { enum: SECURITY_EVENTS }).notNull(),
    ipAddress: text('ip_address'),
    /** Name of the passkey at the time of the event. */
    passkeyName: text('passkey_name'),
  },
  (table) => [index('auth_security_log_at_idx').on(table.at)],
);
