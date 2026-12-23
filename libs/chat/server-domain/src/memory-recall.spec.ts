import { afterEach, beforeEach, expect, it } from 'bun:test';
import { contextRepository } from '@taube-bot/chat/server-data';
import { openContext } from './context/service';
import { setupChat, AGENT, until } from './testing/chat-test-setup';

let t: ReturnType<typeof setupChat>;
let context: ReturnType<typeof openContext>;
beforeEach(() => {
  t = setupChat();
  context = openContext({
    db: t.db,
    now: () => t.clock.now(),
    instructions: () => ({ global: '', agent: '', backend: 'codex' }),
  });
});
afterEach(() => t.close());

function save(key: string, text: string, scope: string = AGENT, pinned = false) {
  expect(context.store.command({ action: 'save', scope, key, text, pinned }).error).toBeNull();
}
function find(query: string) {
  return context.store.tool(AGENT, { action: 'search', query }).items.map((i) => i.key);
}
it('searches by prefix and German spellings in both directions while requiring all terms', () => {
  save('Zinnfalter', 'Moosgrün Straße Träger Ölberg');
  save('Andere', 'Moosgruen');
  save('Hidden', 'Moosgrün', 'other');
  expect(find('ZINNFAL moosgruen strasse traeger oelberg')).toEqual(['Zinnfalter']);
  expect(find('moosgrün').sort()).toEqual(['Andere', 'Zinnfalter']);
  expect(find('Moosgrun')).toEqual(['Zinnfalter']);
  expect(find('zinnfal absent')).toEqual([]);
  expect(find('** : " -')).toEqual([]);
  expect(
    context.store.command({ action: 'list', scope: AGENT, query: 'Zinnfal' }).items,
  ).toHaveLength(1);
});
it('ranks exact title matches before newer prefixes and body hits', () => {
  save('Garden', 'Violet');
  save('Gardening', 'Rose');
  save('Gardenia', 'Garden');
  save('Plan', 'Garden');
  expect(find('Garden')[0]).toBe('Garden');
});
it('selects pins, then strongest matches without matching routine request words', async () => {
  save('Pinned', 'Top', '@global', true);
  save('Zinnfalter', 'Moosgrün');
  save('Andere', 'Zinnfalter');
  save('Bitte', 'Wie lautet das?');
  save('Personal', 'Welche Farben sind das?', 'other');
  const query = 'Bitte, wie lautet das? Zinnfal Moosgruen';
  const preview = await context.command({ action: 'preview', agentId: AGENT, query });
  expect(preview.inspection?.blocks.filter((b) => b.kind === 'memory').map((b) => b.text)).toEqual([
    '- Pinned: Top',
    '- Zinnfalter: Moosgrün',
    '- Andere: Zinnfalter',
  ]);
  expect(context.store.candidates(AGENT, 'Wie lautet das? Bitte!').map((m) => m.key)).toEqual([
    'Pinned',
  ]);
});
it('finds historical summaries by spelling and prefix in the owner and tool archives', async () => {
  t.chat.send(AGENT, { mode: 'new', content: 'Zinnfalter' });
  await until(() => t.fake.run('run-1')?.watchers.length === 1);
  t.fake.say('run-1', 'Moosgrün');
  t.fake.finish('run-1');
  await until(() => t.chat.page(AGENT, { limit: 20 }).messages.length === 2);
  context.schedule(AGENT, 1, 0);
  await context.process();
  const query = 'zinnfal moosgruen';
  const result = await context.command({ action: 'list', agentId: AGENT, query });
  expect(result.summaries).toHaveLength(1);
  const repo = contextRepository(t.db);
  expect(repo.search(AGENT, { action: 'search', query }, 0)).toHaveLength(1);
  expect(repo.search('other', { action: 'search', query }, 0)).toHaveLength(0);
});
it('scores distinct cue words before a single title and avoids partial number codes', () => {
  save('Destination', 'Nordsee Linde');
  save('Linde', 'Other');
  save('Code', '543210');
  expect(context.store.candidates(AGENT, 'Linde Linde Nordsee').map((m) => m.key)).toEqual([
    'Destination',
    'Linde',
  ]);
  expect(find('543')).toEqual([]);
});
it('keeps long natural language queries bounded and handles query operators literally', () => {
  save('Topic', 'Kiesel');
  const words = Array.from({ length: 64 }, (_, i) => 'wort' + i).join(' ');
  expect(context.store.candidates(AGENT, 'Kiesel ' + words)).toHaveLength(1);
  expect(find('Kiesel OR "other"')).toEqual([]);
});
it('preserves the tail of a pending exchange before the summary is ready', async () => {
  t.chat.send(AGENT, { mode: 'new', content: 'Travel ' + 'note '.repeat(60) + 'Falcon912' });
  await until(() => t.fake.run('run-1')?.watchers.length === 1);
  t.fake.say('run-1', 'Noted');
  t.fake.finish('run-1');
  await until(() => t.chat.page(AGENT, { limit: 20 }).messages.length === 2);
  context.schedule(AGENT, 1, 1);
  const result = await context.command({ action: 'preview', agentId: AGENT });
  expect(result.inspection?.blocks.find((b) => b.kind === 'fallback')?.text).toContain('Falcon912');
});
it('limits long lines by Unicode code points and keeps both ends for summaries', async () => {
  const content = 'Start' + '🌱'.repeat(3100) + 'End';
  t.chat.send(AGENT, { mode: 'new', content });
  await until(() => t.fake.run('run-1')?.watchers.length === 1);
  t.fake.say('run-1', 'Noted');
  t.fake.finish('run-1');
  await until(() => t.chat.page(AGENT, { limit: 20 }).messages.length === 2);
  const repo = contextRepository(t.db);
  const lines = repo.lines(1, repo.watermark(1) ?? 0);
  const points = Array.from(lines[0]?.text ?? '');
  expect(points).toHaveLength(3000);
  expect(points.slice(0, 6).join('')).toEqual('Start🌱');
  expect(points.slice(-4).join('')).toEqual('🌱End');
  expect(points.includes('…')).toBeTrue();
  expect(lines[1]?.text).toBe('Noted');
});
