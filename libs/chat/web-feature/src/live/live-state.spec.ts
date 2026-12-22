import { summaryFor, isBrowserTool, chatWidth } from './live-state';
const tool = {
  title: 'Browser navigate',
  kind: 'tool',
  status: 'success',
  startedAt: '2026-01-01T10:00:00Z',
  finishedAt: null,
  index: 0,
};
describe('workspace layout and activity', () => {
  it('fits the workspace and chat even at the extremes of a drag', () => {
    expect(chatWidth(-1)).toBe(36);
    expect(chatWidth(81)).toBe(64);
    expect(chatWidth(52.4)).toBe(52);
  });
  it('keeps only the latest tool summary when activity clears and removes it when locked', () => {
    const activity = { requestId: 'first', tools: [tool], liveOutput: 'transient' };
    const summary = summaryFor(null, { activity });
    expect(summary).toEqual({ requestId: 'first', tools: [tool] });
    expect(summaryFor(summary, { activity: { requestId: null, tools: [] } })).toEqual(summary);
    expect(summaryFor(summary, { activity: { ...activity, requestId: 'second' } })?.requestId).toBe(
      'second',
    );
    expect(summaryFor(summary, { phase: 'locked' })).toBeNull();
  });
  it('recognizes browser tool names in the title or kind', () => {
    expect(isBrowserTool(tool)).toBe(true);
    expect(isBrowserTool({ title: 'Open', kind: 'mcp__playwright__browser_open' })).toBe(true);
    expect(isBrowserTool({ title: 'Read', kind: 'file' })).toBe(false);
  });
});
