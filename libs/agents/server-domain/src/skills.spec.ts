import { test, expect, afterEach } from 'bun:test';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openSkills } from './skills';

const ref = 'a'.repeat(40);
const name = 'demo';
const hit = { name, ref, source: 'owner/repo', description: 'demo' };
const installer = {
  search: async () => [hit],
  inspect: async () => [hit],
  download: async () => ({ ...hit, files: [{ path: 'SKILL.md', content: 'example' }] }),
};
const content = '---\nname: demo\ndescription: Check train times\n---\nTest';
const global = { scope: '@global', name, content, action: 'save' } as const;
function fixture() {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: join(import.meta.dir, '../../../../migrations') });
  const dataDir = mkdtempSync(join(tmpdir(), 'skills-'));
  afterCleanup = () => {
    db.$client.close();
    rmSync(dataDir, { recursive: true, force: true });
  };
  const setup = {
    db,
    dataDir,
    installer,
    ids: () => ['one', 'two', 'taube'],
    now: () => new Date().toISOString(),
  };
  const path = (id: string) => join(dataDir, 'skills', id, 'current', name, 'SKILL.md');
  return { ...openSkills(setup), path, setup };
}
let afterCleanup: () => void = () => undefined;
afterEach(() => afterCleanup());
test('publishes inherited skills, local overrides and exclusions, and restores after restart', async () => {
  const { owner, path, setup } = fixture();
  expect(await owner(global)).not.toHaveProperty('error');
  expect(readFileSync(path('two'), 'utf8')).toBe(content);
  await owner({ action: 'disable', scope: 'one', name });
  expect(existsSync(path('one'))).toBeFalse();
  await owner({ ...global, scope: 'two', content: content + ' local' });
  expect(readFileSync(path('two'), 'utf8')).toBe(content + ' local');
  await owner({ action: 'remove', scope: 'two', name });
  openSkills(setup);
  expect(readFileSync(path('two'), 'utf8')).toBe(content);
  expect(existsSync(path('one'))).toBeFalse();
  expect((await owner({ ...global, name: 'find-skills' })).error).toBeDefined();
});
test('only an owner may apply a pinned request and only once', async () => {
  const { tool, owner, path } = fixture();
  const input = { action: 'install', source: hit.source, name, ref } as const;
  expect((await tool('one', { ...input, scope: 'two' })).error).toBeDefined();
  const { proposals } = await tool('taube', { ...input, scope: 'two' });
  const id = proposals?.[0]?.id;
  expect(id).toBeDefined();
  expect((await tool('one', { action: 'status' })).proposals).toEqual([]);
  expect(existsSync(path('two'))).toBeFalse();
  await owner({ action: 'approve', id });
  expect(readFileSync(path('two'), 'utf8')).toBe('example');
  expect((await owner({ action: 'approve', id })).error).toBeDefined();
});
test('rejects stale approvals and supports rollback without rewriting history', async () => {
  const { tool, owner, path } = fixture();
  await owner(global);
  const { proposals } = await tool('one', { action: 'disable', name });
  const version = (await owner({ action: 'history', scope: '@global', name })).items?.[0]?.version;
  await owner({ ...global, version, content: content + ' changed' });
  expect((await owner({ action: 'approve', id: proposals?.[0]?.id })).error).toBeDefined();
  await owner({ action: 'restore', scope: '@global', name, version });
  expect(readFileSync(path('one'), 'utf8')).toBe(content);
  expect((await owner({ action: 'history', scope: '@global', name })).items).toHaveLength(3);
});
test('a pasted install line is data, never a shell expression', async () => {
  const { owner } = fixture();
  const source = 'npx skills add https://github.com/owner/repo --skill demo';
  expect((await owner({ action: 'inspect', source })).hits).toEqual([hit]);
  expect((await owner({ action: 'inspect', source: source + ' && whoami' })).error).toBeDefined();
  expect((await owner({ action: 'inspect', source: source + ' --yes' })).error).toBeDefined();
});
test('deduplicates requests, preserves a rejection, and never installs a rejected revision', async () => {
  const { owner, tool, path } = fixture();
  const command = { action: 'install', source: hit.source, name, ref } as const;
  const [first, second] = await Promise.all([tool('one', command), tool('one', command)]);
  expect(first).toEqual(second);
  const id = first.proposals?.[0]?.id;
  await owner({ action: 'reject', id });
  expect((await tool('one', { action: 'status', id })).proposals?.[0]?.status).toBe('rejected');
  expect((await owner({ action: 'approve', id })).error).toBeDefined();
  expect(existsSync(path('one'))).toBeFalse();
});
test('a competing owner edit wins over a delayed download', async () => {
  const { setup, path, owner } = fixture();
  const gate = Promise.withResolvers<void>();
  const delayed = openSkills({
    ...setup,
    installer: {
      ...installer,
      download: async () => {
        await gate.promise;
        return installer.download();
      },
    },
  });
  const pending = delayed.owner({ action: 'install', scope: 'one', source: hit.source, name, ref });
  await owner({ ...global, scope: 'one' });
  gate.resolve();
  expect((await pending).error).toBeDefined();
  expect(readFileSync(path('one'), 'utf8')).toBe(content);
});
test('removing a local override returns to the global switch, including a disabled default', async () => {
  const { owner, path } = fixture();
  await owner(global);
  await owner({ action: 'disable', scope: '@global', name });
  expect(existsSync(path('one'))).toBeFalse();
  await owner({ action: 'enable', scope: 'one', name });
  expect(existsSync(path('one'))).toBeTrue();
  expect(existsSync(path('two'))).toBeFalse();
  await owner({ ...global, scope: 'one' });
  await owner({ action: 'remove', scope: 'one', name });
  expect(existsSync(path('one'))).toBeFalse();
});
