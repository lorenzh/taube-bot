import { test, expect } from 'bun:test';
import { AgentId } from '@taube-bot/shared/contracts';
import { liveOutput } from './output';

test('live verification output requires a viewer, a matching run and a recent observation', () => {
  let time = 0;
  const agent = AgentId.parse('demo');
  const other = AgentId.parse('second');
  const view = liveOutput(() => time);
  const start = { runId: crypto.randomUUID(), action: 'start', text: 'pwd' } as const;
  expect(view.receive(agent, start)).toBeFalse();
  view.watch(agent);
  expect(view.receive(other, start)).toBeFalse();
  expect(view.receive(agent, start)).toBeTrue();
  expect(view.receive(agent, { ...start, action: 'output', text: '/workspace\n' })).toBeTrue();
  expect(
    view.receive(agent, { ...start, action: 'end', text: 'exit 0', runId: crypto.randomUUID() }),
  ).toBeFalse();
  expect(view.watch(agent)).toContain('/workspace');
  time += 11000;
  expect(view.receive(agent, { ...start, action: 'end', text: 'exit 0' })).toBeFalse();
  expect(view.watch(agent)).toBe('');
  view.clear(agent);
  expect(view.receive(agent, start)).toBeFalse();
});
