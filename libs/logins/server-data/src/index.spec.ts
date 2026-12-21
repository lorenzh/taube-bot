import { expect, it } from 'bun:test';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import { loginRecords } from './index';
it('§11.7: status updates preserve sealed bytes and isolate backends', () => {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: join(import.meta.dir, '../../../../migrations') });
  const rows = loginRecords(db);
  rows.save('claude', { sealed: Buffer.from('sealed-fixture') });
  rows.save('claude', { lastSuccess: '2026-03-01T10:00:00.000Z' });
  expect(loginRecords(db).read('claude')?.sealed?.toString()).toBe('sealed-fixture');
  expect(rows.read('grok')).toBeUndefined();
});
