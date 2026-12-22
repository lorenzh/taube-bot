import { integer, sqliteTable } from 'drizzle-orm/sqlite-core';
import { chatMessages } from './chat-messages.schema';

/** The first message names the triggering request. Its agent and session own the section. */
export const chatSections = sqliteTable('chat_sections', {
  messageId: integer('message_id')
    .primaryKey()
    .references(() => chatMessages.id, { onDelete: 'cascade' }),
  previousMessageId: integer('previous_message_id').references(() => chatMessages.id, {
    onDelete: 'set null',
  }),
});
