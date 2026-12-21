import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * The audit (spec §6): append only. Rows are never updated; retention deletes rows older
 * than one year. Column values mirror `AuditEvent` of `@taube-bot/audit/contracts`.
 */
export const auditEvents = sqliteTable(
  'audit_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    at: integer('at', { mode: 'timestamp_ms' }).notNull(),
    type: text('type').notNull(),
    /** `user` or an agent ID. */
    actor: text('actor').notNull(),
    agentId: text('agent_id'),
    vaultEntryId: text('vault_entry_id'),
    taubeSessionId: text('taube_session_id'),
    /** `AuditLink` as JSON, or null. */
    link: text('link', { mode: 'json' }),
    /** The run that a run event belongs to, copied from the payload to find open runs. */
    runId: text('run_id'),
    payload: text('payload', { mode: 'json' }).notNull(),
  },
  (table) => [
    index('audit_events_at_idx').on(table.at),
    index('audit_events_agent_id_idx').on(table.agentId),
    index('audit_events_vault_entry_id_idx').on(table.vaultEntryId),
    index('audit_events_run_id_idx').on(table.runId),
  ],
);
