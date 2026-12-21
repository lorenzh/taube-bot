import { IDLE_MINUTES, MEMORY_PER_CONTAINER_MIB } from '@taube-bot/runtime/contracts/settings';
import { sql } from 'drizzle-orm';
import { check, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** The one row of the server settings (spec §11.3). */
export const SERVER_SETTINGS_ROW_ID = 1;

/** A number of the contracts inside SQL text; never input. */
const literal = (value: number) => sql.raw(String(value));

/**
 * Server settings of all devices (spec §11.3): one row with a fixed ID, absent until the
 * first save, so the defaults live in code. The checks keep a hand-edited database from
 * giving the runtime a value outside the limits of the contracts.
 */
export const serverSettings = sqliteTable(
  'server_settings',
  {
    id: integer('id').primaryKey(),
    idleMinutes: integer('idle_minutes').notNull(),
    maxRunning: integer('max_running').notNull(),
    memoryPerContainerMib: integer('memory_per_container_mib').notNull(),
    /** Counts the saves; devices order `settings.changed` events by it. */
    revision: integer('revision').notNull(),
    /** UTC ISO string. */
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    check(
      'server_settings_single_row_check',
      sql`${table.id} = ${literal(SERVER_SETTINGS_ROW_ID)}`,
    ),
    check(
      'server_settings_idle_check',
      sql`${table.idleMinutes} BETWEEN ${literal(IDLE_MINUTES.min)} AND ${literal(IDLE_MINUTES.max)}`,
    ),
    check('server_settings_running_check', sql`${table.maxRunning} >= 1`),
    check(
      'server_settings_memory_check',
      sql`${table.memoryPerContainerMib} >= ${literal(MEMORY_PER_CONTAINER_MIB.min)} AND ${table.memoryPerContainerMib} % ${literal(MEMORY_PER_CONTAINER_MIB.step)} = 0`,
    ),
  ],
);

export type ServerSettingsRow = typeof serverSettings.$inferSelect;
