import { index, integer, sqliteTable, text, primaryKey } from 'drizzle-orm/sqlite-core';
import type { MemoryItem } from '@taube-bot/chat/contracts';
export const memories = sqliteTable(
  'memories',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    scope: text('scope').notNull(),
    key: text('key').notNull(),
    normalized: text('normalized').notNull(),
    text: text('text').notNull(),
    pinned: integer('pinned', { mode: 'boolean' }).notNull(),
    sourceId: integer('source_id'),
    version: integer('version').notNull(),
    createdAt: text('created_at').notNull(),
    author: text('author').notNull(),
    status: text('status', { enum: ['active', 'archived', 'pending'] }).notNull(),
    archive: integer('archive', { mode: 'boolean' }).notNull(),
    targetId: integer('target_id'),
    targetVersion: integer('target_version'),
  },
  (t) => [
    index('memory_scope').on(t.scope, t.status, t.normalized),
    index('memory_source').on(t.sourceId),
    index('memory_target').on(t.targetId),
  ],
);
export const memoryVersions = sqliteTable(
  'memory_versions',
  {
    id: integer('id')
      .notNull()
      .references(() => memories.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    sourceId: integer('source_id'),
    data: text('data', { mode: 'json' }).$type<Omit<MemoryItem, 'sourceId'>>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.id, t.version] }), index('version_source').on(t.sourceId)],
);

export const memoryExclusions = sqliteTable(
  'memory_exclusions',
  {
    scope: text('scope').notNull(),
    length: integer('length').notNull(),
    digest: text('digest').notNull(),
  },
  (t) => [primaryKey({ columns: [t.scope, t.length, t.digest] })],
);
