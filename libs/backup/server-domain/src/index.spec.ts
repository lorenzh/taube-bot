import { it, expect, afterEach } from 'bun:test';
import { Database } from 'bun:sqlite';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  statSync,
  rmSync,
  symlinkSync,
  readdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createManualClock } from '@taube-bot/platform/server-kit';
import { backup, nextBackup, startBackup } from './index';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const now = new Date('2026-03-29T01:17:00Z');
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'snapshot-'));
  roots.push(root);
  for (const dir of [
    'workspaces',
    'homes',
    'cred',
    'global',
    'db',
    'backup',
    'restore',
    'homes/.cache',
    'workspaces/node_modules',
  ]) {
    mkdirSync(join(root, dir));
    writeFileSync(join(root, dir, 'fixture'), 'data');
  }
  const db = new Database(join(root, 'db/taube-bot.sqlite'));
  db.run('CREATE TABLE sample AS SELECT 42 AS n');
  db.close();
  return root;
}
it('§14.1: restores the snapshot and allowed trees without cache, secrets or the live database', async () => {
  const root = fixture();
  writeFileSync(join(root, 'vault.key'), 'excluded');
  symlinkSync('../vault.key', join(root, 'homes/link'));
  const file = await backup(root, now);
  expect(statSync(file).mode & 0o777).toBe(0o600);
  const restore = join(root, 'restore');
  expect(Bun.spawnSync(['tar', '-xf', file, '-C', restore]).exitCode).toBe(0);
  for (const dir of ['workspaces', 'homes', 'cred', 'global'])
    expect(readFileSync(join(restore, dir, 'fixture'), 'utf8')).toBe('data');
  for (const path of [
    'db/fixture',
    'homes/.cache',
    'workspaces/node_modules',
    'vault.key',
    'homes/link',
    'backup',
  ])
    expect(existsSync(join(restore, path))).toBe(false);
  const db = new Database(join(restore, 'db/taube-bot.sqlite'), { readonly: true });
  expect(db.query('SELECT n FROM sample').get()).toEqual({ n: 42 });
  db.close();
});
it('§14.1: only expires managed archives after a successful backup', async () => {
  const root = fixture();
  const old = await backup(root, new Date('2026-03-21T01:17:00Z'));
  const keep = await backup(root, new Date('2026-03-28T01:17:00Z'));
  const other = join(root, 'backup/pre-migration-test.sqlite');
  writeFileSync(other, 'keep');
  await backup(root, now);
  expect(existsSync(old)).toBe(false);
  expect(existsSync(keep)).toBe(true);
  expect(existsSync(other)).toBe(true);
});
it('§14.1: rejects substituted archive roots and cleans temporary files', async () => {
  const root = fixture();
  rmSync(join(root, 'homes'), { recursive: true });
  symlinkSync('db', join(root, 'homes'));
  await expect(backup(root, now)).rejects.toThrow();
  expect(readdirSync(join(root, 'backup'))).toEqual(['fixture']);
});
it('§14.1: plans at 03:17 server time across clock changes', () => {
  expect(nextBackup(new Date('2026-03-28T03:00:00Z'), 'Europe/Berlin').toISOString()).toBe(
    now.toISOString(),
  );
});
it('§14.3: a failed run alerts once and schedules the following night', async () => {
  const clock = createManualClock(new Date('2026-01-03T03:16:59Z'));
  let alerts = 0;
  const job = startBackup({
    clock,
    zone: 'UTC',
    run: () => Promise.reject(new Error('test')),
    failed: () => alerts++,
  });
  clock.advance(1000);
  await Bun.sleep(0);
  expect(alerts).toBe(1);
  clock.advance(86400000);
  await Bun.sleep(0);
  expect(alerts).toBe(2);
  job.close();
});

it('§14.1: snapshots committed WAL data while the server connection is open', async () => {
  const root = fixture();
  const writer = new Database(join(root, 'db/taube-bot.sqlite'));
  writer.run('PRAGMA journal_mode=WAL');
  writer.run('INSERT INTO sample VALUES (43)');
  writer.run('BEGIN IMMEDIATE');
  writer.run('INSERT INTO sample VALUES (44)');
  try {
    const file = await backup(root, now);
    const restore = join(root, 'restore');
    expect(Bun.spawnSync(['tar', '-xf', file, '-C', restore]).exitCode).toBe(0);
    const snapshot = new Database(join(restore, 'db/taube-bot.sqlite'), { readonly: true });
    expect(snapshot.query('SELECT n FROM sample ORDER BY n').all()).toEqual([{ n: 42 }, { n: 43 }]);
    snapshot.close();
  } finally {
    writer.run('ROLLBACK');
    writer.close();
  }
});
