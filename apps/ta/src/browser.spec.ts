import { expect, it } from 'bun:test';
import { mcp } from './commands/mcp';
import { run } from './run';
import { createTestIo } from './test-io';

const rpc = (id: number | undefined, method: string, params = {}) =>
  JSON.stringify({ jsonrpc: '2.0', id, method, params });

async function* lines(...messages: string[]) {
  yield new TextEncoder().encode(messages.join('\n'));
}

const START = [
  rpc(1, 'initialize', { protocolVersion: '2025-06-18' }),
  rpc(undefined, 'notifications/initialized'),
];

it('offers only browser tools and needs no agent API call to list them', async () => {
  const t = createTestIo(() => new Response(null, { status: 500 }));
  expect(
    await run(['browser', 'mcp'], { ...t.io, input: lines(...START, rpc(2, 'tools/list')) }),
  ).toBe(0);
  const listed = JSON.parse(t.printed[1] ?? '') as { result: { tools: { name: string }[] } };
  const names = listed.result.tools.map((tool) => tool.name);
  expect(names).toContain('browser_navigate');
  expect(names.every((name) => name.startsWith('browser_'))).toBe(true);
  expect(t.requests).toEqual([]);
});

it('rejects arguments to the browser MCP command', async () => {
  const t = createTestIo(() => new Response(null, { status: 500 }));
  expect(await run(['browser', 'mcp', '--port', '9222'], t.io)).toBe(2);
});

it('returns an image result as an MCP image item next to the JSON text', async () => {
  const t = createTestIo(() => new Response(null, { status: 500 }));
  const tool = { name: 'demo_shot', description: 'synthetic', inputSchema: {} };
  const call = rpc(2, 'tools/call', { name: 'demo_shot', arguments: {} });
  await mcp(
    { ...t.io, input: lines(...START, call) },
    {
      name: 'demo',
      tools: [tool],
      invoke: async () => ({
        url: 'https://example.test/',
        image: { data: 'AAAA', mimeType: 'image/jpeg' },
      }),
    },
  );
  expect(JSON.parse(t.printed[1] ?? '')).toEqual({
    jsonrpc: '2.0',
    id: 2,
    result: {
      content: [
        { type: 'image', data: 'AAAA', mimeType: 'image/jpeg' },
        { type: 'text', text: '{"url":"https://example.test/"}' },
      ],
      isError: false,
    },
  });
});
