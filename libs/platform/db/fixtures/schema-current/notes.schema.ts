import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// The synthetic schema one release later: `body` becomes optional. SQLite cannot drop
// NOT NULL in place, so drizzle-kit rebuilds `notes` while `note_tags` refers to it.
export const notes = sqliteTable('notes', {
  id: integer('id').primaryKey(),
  body: text('body'),
});

export const noteTags = sqliteTable('note_tags', {
  id: integer('id').primaryKey(),
  noteId: integer('note_id')
    .notNull()
    .references(() => notes.id),
  label: text('label').notNull(),
});
