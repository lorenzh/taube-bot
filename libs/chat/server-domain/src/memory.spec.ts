import { beforeEach, expect, it } from 'bun:test';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import { openMemoryStore } from './memory';
let store: ReturnType<typeof openMemoryStore>;
const record = {
  action: 'save',
  scope: '@global',
  key: 'Travel',
  text: 'By train',
  pinned: false,
} as const;
beforeEach(() => {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: join(import.meta.dir, '../../../../migrations') });
  store = openMemoryStore(db);
});
it('searches only effective scoped facts, and guards concurrent edits', () => {
  const a = store.command(record).items[0];
  expect(a).toBeDefined();
  store.command({ ...record, scope: 'global', text: 'By bike' });
  expect(store.command({ action: 'list', scope: 'global' }).items).toHaveLength(2);
  expect(store.candidates('global', 'train')).toEqual([]);
  expect(store.tool('global', { action: 'search', query: 'train' }).items).toHaveLength(0);
  expect(
    store.tool('global', { action: 'search', query: 'train', scope: 'global' }).items,
  ).toHaveLength(1);
  expect(store.candidates('other', 'train')[0]?.key).toBe('Travel');
  expect(store.tool('other', { action: 'search', query: 'bike' }).items).toEqual([]);
  expect(store.tool('other', { action: 'get', id: 2 }).error).toBe('missing');
});
it('protects against stale writes, restores old versions as new ones and handles hard deletion', () => {
  const first = store.command(record).items[0];
  if (!first) throw Error('save');
  const id = first.id;
  const edit = { ...record, id, version: 1, text: 'By bus' };
  expect(store.command(edit).items[0]?.version).toBe(2);
  expect(store.command(edit).error).toBe('conflict');
  expect(store.command({ ...record, key: 'TRAVEL' }).error).toBe('conflict');
  expect(store.tool('writer', { action: 'search', query: 'train' }).items).toHaveLength(0);
  expect(store.command({ action: 'archive', id, version: 2 }).items[0]?.status).toBe('archived');
  expect(store.command({ action: 'restore', id, version: 3, from: 1 }).items[0]).toMatchObject({
    text: 'By train',
    version: 4,
  });
  expect(store.tool('writer', { action: 'history', id }).items.map((x) => x.version)).toEqual([
    4, 3, 2, 1,
  ]);
  expect(store.command({ action: 'delete', id, version: 4 }).error).toBeNull();
  expect(store.command({ action: 'history', id }).items).toHaveLength(0);
  expect(store.candidates('writer', 'train')).toEqual([]);
});
it('prevents global pins overflowing agent budgets', () => {
  expect(
    store.command({ ...record, pinned: true, scope: 'editor', text: 'a'.repeat(800) }).error,
  ).toBeNull();
  expect(store.command({ ...record, pinned: true, text: 'b'.repeat(400) }).error).toBe('limit');
  expect(store.candidates('editor', '')).toHaveLength(1);
});
function sourced(withoutMemory = false) {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: join(import.meta.dir, '../../../../migrations') });
  db.$client.run(
    "INSERT INTO chat_sessions(agent_id,backend,started_at) VALUES('editor','codex','2026-03-01T10:00:00.000Z')",
  );
  db.$client.run(
    "INSERT INTO chat_messages(agent_id,chat_session_id,role,kind,request_id,text,status,tools,omitted_tools,created_at) VALUES('editor',1,'user','message','example','By rail','complete','[]',0,'2026-03-01T10:00:00.000Z')",
  );
  if (withoutMemory) db.$client.run('UPDATE chat_sessions SET without_memory=1');
  return openMemoryStore(db);
}
const proposal = {
  action: 'propose',
  scope: 'global',
  key: 'Travel',
  text: 'By rail',
  sourceId: 1,
} as const;
it('binds proposals to permitted sources and accepts only by owner action', () => {
  store = sourced();
  expect(store.tool('other', proposal).error).toBe('invalid');
  const pending = store.tool('editor', proposal).items[0];
  if (!pending) throw Error('proposal');
  expect(store.tool('editor', { action: 'get', id: pending.id }).error).toBe('missing');
  expect(store.candidates('editor', 'rail')).toHaveLength(0);
  const accepted = store.command({ action: 'accept', id: pending.id, version: 1 }).items[0];
  if (!accepted) throw Error('approval');
  expect(store.candidates('other', 'rail')[0]?.author).toBe('editor');
  expect(store.tool('other', { action: 'get', id: accepted.id }).items[0]?.sourceId).toBeNull();
  expect(store.tool('editor', { action: 'get', id: accepted.id }).items[0]?.sourceId).toBe(1);
  store.tool('editor', proposal);
  expect(store.countForSession('editor', 1)).toBe(1);
  store.removeSession('editor', 1, true);
  expect(store.command({ action: 'list', scope: '@global', status: 'pending' }).items).toHaveLength(
    0,
  );
  expect(store.command({ action: 'history', id: accepted.id }).items[0]?.sourceId).toBeNull();
  expect(store.countForSession('editor', 1)).toBe(0);
});
it('removes all versions when deleting the source, including pending corrections', () => {
  store = sourced();
  store.command({ ...record, sourceId: 1 });
  store.tool('editor', { ...proposal, id: 1, version: 1 });
  store.command({ ...record, id: 1, version: 1, text: 'updated' });
  expect(store.command({ action: 'accept', id: 2, version: 1 }).error).toBe('conflict');
  store.removeSession('editor', 1, false);
  expect(store.command({ action: 'list', scope: '@global' }).items).toHaveLength(0);
  expect(store.command({ action: 'history', id: 1 }).items).toHaveLength(0);
});
it('forbids citations of memory-free sessions', () => {
  expect(sourced(true).tool('editor', proposal).error).toBe('invalid');
});
it('accounts for the label punctuation, rounding and the line break on each pin', () => {
  expect(store.command({ ...record, key: 'x', pinned: true, text: 'x'.repeat(1193) }).error).toBe(
    'limit',
  );
  expect(
    store.command({ ...record, key: 'x', pinned: true, text: 'x'.repeat(1192) }).error,
  ).toBeNull();
});
it('limits global proposals to the global review queue and blocks credential-like text', () => {
  store = sourced();
  expect(store.tool('editor', proposal).error).toBeNull();
  expect(store.command({ action: 'list', scope: 'editor', status: 'pending' }).items).toHaveLength(
    0,
  );
  expect(store.tool('editor', { ...proposal, text: 'password=synthetic-test' }).error).toBe(
    'invalid',
  );
  expect(store.command({ ...record, text: 'password=synthetic-test' }).error).toBe('invalid');
});
it('boosts key matches and pages only authorized hits, regardless of foreign rows', () => {
  store.command({ ...record, key: 'Travel', text: 'By train' });
  for (let index = 0; index < 6; index++) {
    store.command({ ...record, key: 'Remote ' + index, text: 'Travel', scope: 'other' });
    store.command({ ...record, key: 'Info ' + index, text: 'Travel', scope: 'editor' });
  }
  const query = { action: 'search', query: 'Travel' } as const;
  const page = store.tool('editor', query);
  expect(page.items[0]?.key).toBe('Travel');
  expect(page.nextOffset).toBe(5);
  expect(store.tool('editor', { ...query, offset: 5 }).items).toHaveLength(2);
  expect(store.tool('editor', { ...query, until: '2020-01-01T00:00:00Z' }).items).toHaveLength(0);
});
it('recognizes replaced and archived facts in summaries, independent of pin edits and formatting', () => {
  store.command({ ...record, text: 'Train 17' });
  const summary = 'Booking for TRAIN\n１７.';
  expect(store.suppression('editor')(summary)).toBe(false);
  store.command({ ...record, id: 1, version: 1, text: 'Train 17', pinned: true });
  expect(store.suppression('editor')(summary)).toBe(false);
  store.command({ ...record, id: 1, version: 2, text: 'Bus 6' });
  expect(store.suppression('editor')(summary)).toBe(true);
  expect(store.suppression('editor')('Train 170')).toBe(false);
  expect(store.suppression('editor')('Bus 6!')).toBe(false);
  store.command({ action: 'archive', id: 1, version: 3 });
  expect(store.suppression('editor')('Bus 6!')).toBe(true);
  store.command({ action: 'restore', id: 1, version: 4, from: 1 });
  expect(store.suppression('editor')(summary)).toBe(false);
  store.command({ action: 'delete', id: 1, version: 5 });
  expect(store.suppression('editor')('Bus 6!')).toBe(true);
  expect(store.suppression('other')(summary)).toBe(true);
});
it('suppresses overridden globals and pending suggestions only for the affected agent', () => {
  store = sourced();
  store.command(record);
  store.command({ ...record, key: 'TRAVEL', scope: 'editor', text: 'By bus' });
  store.tool('editor', proposal);
  expect(store.suppression('editor')('By rail')).toBe(true);
  expect(store.suppression('editor')('By train')).toBe(true);
  expect(store.suppression('other')('By train')).toBe(false);
  store.command({ ...record, scope: 'editor', id: 2, version: 1 });
  expect(store.suppression('editor')('By train')).toBe(false);
  expect(store.suppression('editor')('By bus')).toBe(true);
  expect(store.suppression('other')('By bus')).toBe(false);
});
it('filters pending and rejected suggestions only for the proposer until reapproved', () => {
  store = sourced();
  store.tool('editor', proposal);
  for (const phase of ['pending', 'rejected']) {
    if (phase === 'rejected')
      expect(store.command({ action: 'reject', id: 1, version: 1 }).error).toBeNull();
    expect(store.suppression('editor')('Travel BY\nRAIL.')).toBe(true);
    expect(store.suppression('other')('By rail')).toBe(false);
    expect(store.suppression('editor')('By railway')).toBe(false);
  }
  store.tool('editor', proposal);
  expect(store.command({ action: 'accept', id: 2, version: 1 }).error).toBeNull();
  expect(store.suppression('editor')('By rail')).toBe(false);
});
it('keeps deletion filters across restarts without retaining values or affecting other scopes', () => {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: join(import.meta.dir, '../../../../migrations') });
  const first = openMemoryStore(db);
  first.command({ ...record, scope: 'editor', text: 'Ibis 17' });
  first.command({ action: 'archive', id: 1, version: 1 });
  first.command({ action: 'delete', id: 1, version: 2 });
  const reopened = openMemoryStore(db);
  expect(reopened.suppression('editor')('✅ IBIS １７!')).toBe(true);
  expect(reopened.suppression('other')('Ibis 17')).toBe(false);
  expect(reopened.suppression('editor')('Ibis 170')).toBe(false);
  const rows = db.$client.query('SELECT * FROM memory_exclusions').all();
  expect(rows).toHaveLength(1);
  expect(JSON.stringify(rows).toLowerCase()).not.toContain('ibis');
  db.$client.close();
});
it('protects suggested replacements removed with their target', () => {
  store = sourced();
  store.command(record);
  store.tool('editor', { ...proposal, id: 1, version: 1 });
  store.command({ action: 'delete', id: 1, version: 1 });
  expect(store.suppression('editor')('By rail')).toBe(true);
  expect(store.suppression('other')('By rail')).toBe(false);
  expect(store.suppression('other')('By train')).toBe(true);
});
