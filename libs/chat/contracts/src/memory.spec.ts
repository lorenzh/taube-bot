import { expect, it } from 'bun:test';
import { MemoryCommand, MemoryTool } from './memory';
it('rejects invalid limits, agent-selected identities and partial version guards', () => {
  const valid = {
    action: 'save',
    scope: 'global',
    key: 'Transport',
    text: 'By train',
    pinned: false,
  };
  expect(MemoryCommand.safeParse(valid).success).toBe(true);
  for (const patch of [
    { id: 1 },
    { version: 1 },
    { key: '  ' },
    { text: 'x'.repeat(1601) },
    { scope: '@other' },
  ]) {
    expect(MemoryCommand.safeParse({ ...valid, ...patch }).success).toBe(false);
  }
  expect(MemoryTool.safeParse({ ...valid, action: 'propose', sourceId: 1 }).success).toBe(false);
  expect(MemoryTool.safeParse({ action: 'search', query: 'x', scope: 'other' }).success).toBe(
    false,
  );
  expect(MemoryTool.safeParse({ action: 'search', query: 'x'.repeat(257) }).success).toBe(false);
});
