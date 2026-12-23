import { expect, it } from 'bun:test';
import { parseComputerRequest } from './schema';
import { createTestIo } from '../test-io';
import { run } from '../run';
import { computerTools, runComputerTool } from './tools';

it('defaults to a single left click and a single scroll step', () => {
  expect(parseComputerRequest({ action: 'click', x: 0, y: 1079 })).toEqual({
    action: 'click',
    x: 0,
    y: 1079,
    button: 'left',
    clicks: 1,
  });
  expect(parseComputerRequest({ action: 'scroll', direction: 'up' })).toEqual({
    action: 'scroll',
    direction: 'up',
    steps: 1,
  });
});
it('never accepts extra fields, invalid text, unsupported actions or invalid coordinates', () => {
  for (const request of [
    { action: 'screenshot', display: ':1' },
    { action: 'type', text: 'abc\n' },
    { action: 'type', text: 'a'.repeat(257) },
    { action: 'move', x: 1920, y: 0 },
    { action: 'click', x: -1, y: 5 },
    { action: 'click', x: 1, y: 5, clicks: 3 },
    { action: 'drag', x: 0, y: 0, toX: 1, toY: 0.1 },
    { action: 'scroll', direction: 'up', steps: 11 },
    { action: 'press_key', key: 'ctrl+\n' },
    { action: 'shell' },
  ])
    expect(() => parseComputerRequest(request)).toThrow();
});
it('advertises strict computer tools only with opt-in', () => {
  expect(computerTools(false).map((t) => t.name)).toEqual(['computer_status']);
  const enabled = computerTools(true);
  expect(enabled.map((t) => t.name).sort()).toEqual([
    'computer_click',
    'computer_drag',
    'computer_move',
    'computer_press_key',
    'computer_screenshot',
    'computer_scroll',
    'computer_status',
    'computer_type',
  ]);
  for (const tool of enabled) expect(tool.inputSchema.additionalProperties).toBe(false);
});
it('cannot replace an action or bypass the policy with crafted fields', async () => {
  expect(await runComputerTool('move', { action: 'screenshot' }, undefined)).toBeUndefined();
  expect(await runComputerTool('screenshot', {}, undefined)).toEqual({
    error: 'desktop.computer-disabled',
  });
});
it('offers a status tool over stdio without an API call or desktop startup', async () => {
  const test = createTestIo(() => new Response(null, { status: 500 }));
  const rpc = (id: number | undefined, method: string, params = {}) =>
    JSON.stringify({ jsonrpc: '2.0', id, method, params });
  async function* input() {
    yield Buffer.from(
      [
        rpc(1, 'initialize', { protocolVersion: '2025-06-18' }),
        rpc(undefined, 'notifications/initialized'),
        rpc(2, 'tools/list'),
      ].join('\n'),
    );
  }
  expect(await run(['computer', 'mcp'], { ...test.io, input: input() })).toBe(0);
  expect(test.printed[1]).toContain('computer_status');
  expect(test.requests).toEqual([]);
});
