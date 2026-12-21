import { expect, it } from 'bun:test';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import { pushRepository } from './index';
it('§11.6: VAPID keys persist across openings', () => {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: join(import.meta.dir, '../../../../migrations') });
  const keys = { publicKey: 'public', privateKey: 'private' };
  expect(pushRepository(db).keys(() => keys)).toEqual(keys);
  expect(
    pushRepository(db).keys(() => {
      throw Error('replaced');
    }),
  ).toEqual(keys);
});
