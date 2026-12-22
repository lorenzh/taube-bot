import { expect, it } from 'bun:test';
import { LiveActivity } from '@taube-bot/chat/contracts';
import type { ToolEvent } from '@losoft/taube/contract';
import { AgentId } from '@taube-bot/shared/contracts';
import { AGENT, setupChat, until } from './testing/chat-test-setup';
import { readLiveActivity } from './turn/live-activity';

const command = (title: string): ToolEvent => ({
  type: 'tool',
  title,
  kind: 'execute',
  status: 'in_progress',
  startedAt: '2026-12-21T09:00:00.000Z',
  finishedAt: null,
  toolCallId: 'private-id',
});

it('tracks updates to the latest 30 tools only while this agent runs', async () => {
  const test = setupChat();
  try {
    const sent = test.chat.send(AGENT, { content: 'Test', mode: 'continue' });
    if (!sent.ok) throw Error(sent.code);
    await until(() => test.fake.run('run-1')?.watchers.length === 1);
    const stream = test.fake.run('run-1')?.watchers[0];
    const emit = (index: number, event: ToolEvent) =>
      stream?.push({ type: 'event', seq: index + 1, turn: 1, index, event });
    for (let i = 0; i < 30; i++) emit(i, command('git status'));
    emit(30, command('ta vault get private-key'));
    emit(31, command('curl -u private-value'));
    await until(() => readLiveActivity(AGENT).tools.at(-1)?.index === 31);
    const data = LiveActivity.parse(readLiveActivity(AGENT));
    expect(data.requestId).toBe(sent.value.requestId);
    expect(data.tools).toHaveLength(30);
    expect(data.tools[0]).toMatchObject({ index: 2, title: 'git status' });
    expect(JSON.stringify(data)).not.toContain('private');
    expect(readLiveActivity(AgentId.parse('another')).tools).toEqual([]);
    emit(31, { ...command('curl -u private-value'), status: 'failed' });
    await until(() => readLiveActivity(AGENT).tools.at(-1)?.status === 'failed');
    test.fake.finish('run-1', 'failed');
    await until(() => test.queue.findByRequestId(sent.value.requestId)?.status !== 'sent');
    expect(readLiveActivity(AGENT)).toEqual({ requestId: null, tools: [] });
    expect(JSON.stringify(test.chat.page(AGENT, { limit: 5 }))).not.toContain('private');
  } finally {
    test.close();
  }
});
