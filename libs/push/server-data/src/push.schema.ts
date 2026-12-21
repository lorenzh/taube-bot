import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { PushSubscription } from '@taube-bot/push/contracts';
export const vapidKeys = sqliteTable('vapid_keys', {
  id: integer('id').primaryKey(),
  publicKey: text('public_key').notNull(),
  privateKey: text('private_key').notNull(),
});
export const subscriptions = sqliteTable('push_subscriptions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  endpoint: text('endpoint').notNull().unique(),
  device: text('device', { mode: 'json' }).$type<PushSubscription>().notNull(),
});
