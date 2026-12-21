import {
  OUTPUT_MODES,
  VAULT_ENTRY_STATES,
  VAULT_ENTRY_TYPES,
  type OpenFields,
} from '@taube-bot/vault/contracts';
import type { AgentId, VaultEntryId } from '@taube-bot/shared/contracts';
import {
  blob,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

/** Vault entries (spec §5.2) without their secret values. Times are UTC ISO strings. */
export const vaultEntries = sqliteTable(
  'vault_entries',
  {
    id: text('id').$type<VaultEntryId>().primaryKey(),
    name: text('name').notNull(),
    description: text('description').notNull(),
    type: text('type', { enum: VAULT_ENTRY_TYPES }).notNull(),
    host: text('host'),
    programs: text('programs', { mode: 'json' }).$type<string[]>().notNull(),
    openFields: text('open_fields', { mode: 'json' }).$type<OpenFields>().notNull(),
    state: text('state', { enum: VAULT_ENTRY_STATES }).notNull(),
    outputMode: text('output_mode', { enum: OUTPUT_MODES }).notNull(),
    /** `user` or the ID of the agent that asked for the entry. */
    createdBy: text('created_by').notNull(),
    /** The creating agent was deleted (spec §9.1). */
    orphaned: integer('orphaned', { mode: 'boolean' }).notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('vault_entries_name_idx').on(table.name),
    index('vault_entries_created_by_idx').on(table.createdBy, table.createdAt),
  ],
);

/**
 * Secret fields of an entry (spec §5.4). `sealed` is the AES-256-GCM output of the value,
 * bound to entry and field name; the plain value is never stored. `keyId` names the vault
 * key that sealed it, so a value under a lost key is found.
 */
export const vaultSecretFields = sqliteTable(
  'vault_secret_fields',
  {
    entryId: text('entry_id')
      .$type<VaultEntryId>()
      .notNull()
      .references(() => vaultEntries.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** Order the fields were named in. */
    position: integer('position').notNull(),
    sealed: blob('sealed', { mode: 'buffer' }),
    keyId: text('key_id'),
    setAt: text('set_at'),
  },
  (table) => [primaryKey({ columns: [table.entryId, table.name] })],
);

/** Which agent may see and use which entry (spec §5.1 rule 1). */
export const vaultAssignments = sqliteTable(
  'vault_assignments',
  {
    entryId: text('entry_id')
      .$type<VaultEntryId>()
      .notNull()
      .references(() => vaultEntries.id, { onDelete: 'cascade' }),
    agentId: text('agent_id').$type<AgentId>().notNull(),
    assignedAt: text('assigned_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.entryId, table.agentId] }),
    index('vault_assignments_agent_id_idx').on(table.agentId),
  ],
);

export type VaultEntryRow = typeof vaultEntries.$inferSelect;
export type VaultSecretFieldRow = typeof vaultSecretFields.$inferSelect;
