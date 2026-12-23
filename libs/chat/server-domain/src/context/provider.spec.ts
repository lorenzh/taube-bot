import { expect, it } from 'bun:test';
import { summarize, summarizeBatches } from './provider';

it('keeps decisions at the end of long messages in bounded local handovers', async () => {
  const settings = {
    enabled: true,
    backend: 'local',
    model: 'extractive',
    effort: 'default',
    window: 3,
    budget: 1200,
    retentionDays: 30,
  } as const;
  const result = await summarize(settings, [
    { id: 11, role: 'user', text: 'Plan for ' + '🟢'.repeat(140) + ' Final stop Bergen' },
    { id: 12, role: 'agent', text: 'Agreed' },
  ]);
  for (const value of [result.full, result.short, result.topic]) {
    expect(value).toContain('Plan for');
    expect(value).toContain('Final stop Bergen');
    expect(value).not.toMatch(/[\uD800-\uDFFF]/u);
  }
  expect(result.topic.length).toBeLessThanOrEqual(70);
  expect(result.sources).toEqual([11, 12]);
});

it('retains the cited source IDs of selected batches so exclusions still apply', async () => {
  const lines = Array.from({ length: 6 }, (_, i) => ({
    id: i + 1,
    role: 'user',
    text: 'a'.repeat(3000),
  }));
  const summary = { full: 'Work', short: 'Status', topic: 'Plan' };
  const result = await summarizeBatches(
    lines,
    () => true,
    async (group) => ({
      ...summary,
      sources: group[0]?.role === 'summary' ? [1] : group.map((line) => line.id),
    }),
  );
  expect(result.sources).toEqual([1, 2, 3, 4]);
});
