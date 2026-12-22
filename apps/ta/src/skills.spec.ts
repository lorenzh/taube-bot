import { expect, it, spyOn } from 'bun:test';
import { run } from './run';
import { createTestIo, json } from './test-io';

it('maps CLI options to skill commands, rejecting ambiguity and approval requests', async () => {
  const t = createTestIo(() => json({ proposals: [] }));
  const cli = (...args: string[]) => run(['skills', ...args], t.io);
  expect(await cli('install', 'team/tools', 'travel', '--agent', 'research')).toBe(0);
  expect(await cli('disable', 'travel', '--global')).toBe(0);
  expect(await cli('status', '--id=42')).toBe(0);
  expect(await cli('list', '--global', '--agent', 'research')).toBe(2);
  expect(await cli('approve', '42')).toBe(2);
  expect(t.requests.map((r) => r.body)).toEqual([
    { action: 'install', source: 'team/tools', name: 'travel', scope: 'research' },
    { action: 'disable', name: 'travel', scope: '@global' },
    { action: 'status', id: 42 },
  ]);
});

it('offers only skills tools and refuses action overrides over stdio', async () => {
  const t = createTestIo(() => json({ hits: [] }));
  const rpc = (id: number | undefined, method: string, params = {}) =>
    JSON.stringify({ jsonrpc: '2.0', id, method, params });
  const search = { name: 'skills_search', arguments: { query: 'travel' } };
  async function* input() {
    yield new TextEncoder().encode(
      [
        rpc(1, 'initialize', { protocolVersion: '2025-06-18' }),
        rpc(undefined, 'notifications/initialized'),
        rpc(2, 'tools/list'),
        rpc(3, 'tools/call', { ...search, arguments: { action: 'list' } }),
        rpc(4, 'tools/call', { name: 'skills_approve' }),
        rpc(5, 'tools/call', search),
      ].join('\n'),
    );
  }
  expect(await run(['skills', 'mcp'], { ...t.io, input: input() })).toBe(0);
  expect(t.printed[1]).toContain('skills_install');
  expect(t.printed[1]).not.toContain('memory_');
  expect(t.printed[4]).toContain('"isError":false');
  expect(t.requests.map((r) => r.body)).toEqual([{ action: 'search', query: 'travel' }]);
});

it('returns nonzero when scope is forbidden', async () => {
  const t = createTestIo(() => json({ error: 'forbidden' }));
  expect(await run(['skills', 'list', '--global'], t.io)).toBe(1);
  expect(t.printed[0]).toContain('forbidden');
});

it('allows time for inspection and download only on skill requests', async () => {
  const t = createTestIo(() => json({ hits: [] }));
  const timeouts = spyOn(AbortSignal, 'timeout');
  try {
    await run(['skills', 'inspect', 'team/tools'], t.io);
    await run(['subagents'], t.io);
    expect(timeouts.mock.calls).toEqual([[120000], [30000]]);
  } finally {
    timeouts.mockRestore();
  }
});
