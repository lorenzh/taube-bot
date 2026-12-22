import { expect, it } from 'bun:test';
import { run } from './run';
import { createTestIo, json } from './test-io';
const empty = { items: [], nextOffset: null, error: null };
async function execute(name: string, lines: string[]) {
  const t = createTestIo(() => json(empty));
  const bytes = new TextEncoder().encode(lines.join('\n') + '\n');
  async function* input() {
    for (let i = 0; i < bytes.length; i += 7) yield bytes.subarray(i, i + 7);
  }
  const code = await run(['memory', name], { ...t.io, input: input() });
  return { ...t, code };
}
const rpc = (id: number | undefined, method: string, params = {}) =>
  JSON.stringify({ jsonrpc: '2.0', id, method, params });
it('uses the same validated request from stdin and MCP', async () => {
  const args = { query: 'Fähre', type: 'all' };
  const cli = await execute('search', [JSON.stringify(args)]);
  expect(cli.code).toBe(0);
  expect(cli.requests[0]?.body).toEqual({ ...args, action: 'search' });
  const call = rpc(3, 'tools/call', { name: 'memory_search', arguments: args });
  const mcp = await execute('mcp', [
    call,
    rpc(1, 'initialize', { protocolVersion: '2025-06-18' }),
    rpc(undefined, 'notifications/initialized'),
    rpc(2, 'tools/list'),
    call,
  ]);
  expect(mcp.requests.map((r) => r.body)).toEqual([cli.requests[0]?.body]);
  expect(mcp.printed).toHaveLength(4);
  expect(mcp.printed[1]).toContain('2025-06-18');
  expect(mcp.printed[2]).toContain('memory_propose');
  expect(JSON.parse(mcp.printed[3] ?? '')).toMatchObject({
    id: 3,
    result: { content: [{ type: 'text', text: JSON.stringify(empty) }] },
  });
});
it('never sends forged fields, malformed or oversized frames to the server', async () => {
  const cli = await execute('get', ['{"id":1,"agent":"other"}']);
  expect(cli.code).toBe(2);
  expect(cli.requests).toHaveLength(0);
  const mcp = await execute('mcp', ['x'.repeat(70000), 'bad', rpc(1, 'ping')]);
  expect(mcp.printed).toHaveLength(3);
  expect(mcp.printed[2]).toContain('"result":{}');
  expect(mcp.requests).toHaveLength(0);
});
