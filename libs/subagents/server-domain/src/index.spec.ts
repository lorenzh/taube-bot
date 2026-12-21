import { eventLine } from './views';
import { it, expect } from 'bun:test';
import { AgentId } from '@taube-bot/shared/contracts';
import { describePrompt, parentOf } from './record';
const agentId = AgentId.parse('research');
it('§9.5: bounds prompt and title, falling back to the request ID', () => {
  expect(describePrompt('Title: Read source\n' + 'x'.repeat(5000), 'req').title).toBe(
    'Read source',
  );
  expect(describePrompt('x'.repeat(5000), 'req').prompt).toHaveLength(4000);
  expect(describePrompt('without header', 'req').title).toBe('req');
});
it('§9.5: only the agent fallback uses the current run', () => {
  const parents = { main: new Set(['main']), children: new Set(['child']), current: 'main' };
  expect(parentOf(agentId, 'agent:research', parents)).toEqual({
    parentId: 'main',
    grandchild: false,
  });
  expect(parentOf(agentId, 'child', parents)).toEqual({ parentId: 'child', grandchild: true });
  expect(parentOf(agentId, null, parents).parentId).toBeNull();
});

it('§9.5: keeps the last text line and excludes tool arguments and paths', () => {
  expect(
    eventLine('', { type: 'text', turn: 1, index: 0, responseAppend: 'old\nnew', seq: 1 }),
  ).toBe('new');
  expect(
    eventLine('', {
      type: 'event',
      turn: 1,
      index: 0,
      seq: 2,
      event: {
        type: 'tool',
        title: 'cat /tmp/private',
        kind: 'read',
        status: 'completed',
        startedAt: '',
        finishedAt: null,
        toolCallId: 'a',
      },
    }),
  ).toBe('Tool: read');
});
