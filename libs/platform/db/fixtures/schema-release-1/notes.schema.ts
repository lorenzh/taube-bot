import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// Schema of a synthetic "last release": notes with tags that refer to them.
export const notes = sqliteTable('notes', {
  id: integer('id').primaryKey(),
  body: text('body').notNull(),
});

export const noteTags = sqliteTable('note_tags', {
  id: integer('id').primaryKey(),
  noteId: integer('note_id')
    .notNull()
    .references(() => notes.id),
  label: text('label').notNull(),
});
