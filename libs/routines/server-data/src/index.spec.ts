import { it, expect } from 'bun:test';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import { AgentId } from '@taube-bot/shared/contracts';
import { repository } from './index';
it('§7: an empty database has no due routines', () => {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: join(import.meta.dir, '../../../../migrations') });
  expect(repository(db).list(AgentId.parse('agent'))).toEqual([]);
});
