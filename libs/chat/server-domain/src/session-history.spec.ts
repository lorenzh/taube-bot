import { afterEach, expect, it } from 'bun:test';
import { AgentId } from '@taube-bot/shared/contracts';
import { AGENT, setupChat, until, restartChat, type ChatTest } from './testing/chat-test-setup';
let t: ChatTest;
afterEach(() => t.close());
const summaries = () => t.chat.sessions(AGENT, 0).sessions;
async function exchange(content: string, chatSessionId?: number) {
  const sent = t.chat.send(AGENT, {
    content,
    mode: chatSessionId ? 'continue' : 'new',
    chatSessionId,
  });
  if (!sent.ok) throw new Error(sent.code);
  const id = 'run-' + (t.fake.runs.size + 1);
  await until(() => t.fake.run(id)?.watchers.length === 1);
  t.fake.say(id, 'Done');
  t.fake.finish(id);
  await until(() => t.queue.findByRequestId(sent.value.requestId)?.status === 'done');
  return sent.value.requestId;
}
it('resumes an older chain after restart, scopes pages and updates the active session', async () => {
  t = setupChat();
  const first = await exchange('First');
  await exchange('Other');
  expect(summaries()).toMatchObject([
    { title: 'Other' },
    { title: 'First', messageCount: 2, canResume: true },
  ]);
  t = restartChat(t);
  await exchange('Again', 1);
  expect(t.fake.calls).toContainEqual(
    expect.objectContaining({ op: 'dispatchFollowUp', sessionId: 'run-1', prompt: 'Again' }),
  );
  expect(t.chat.state(AGENT)).toMatchObject({ value: { chatSessionId: 1 } });
  expect(t.chat.page(AGENT, { requestId: first, limit: 10 }).messages.map((m) => m.text)).toEqual([
    'First',
    'Done',
    'Again',
    'Done',
  ]);
  expect(t.chat.page(AGENT, { chatSessionId: 2, limit: 2 }).nextBefore).toBeNull();
  expect(summaries()[0]).toMatchObject({ chatSessionId: 1, messageCount: 4 });
});
it('guards ownership, queued work and deletion', async () => {
  t = setupChat();
  await exchange('Title');
  const other = AgentId.parse('mail');
  expect(t.chat.renameSession(other, 1, 'Hidden').ok).toBeFalse();
  expect(t.chat.deleteSession(other, 1).ok).toBeFalse();
  expect(t.chat.renameSession(AGENT, 1, 'Changed').ok).toBeTrue();
  expect(summaries()[0]?.title).toBe('Changed');
  const reply = { content: 'Again', mode: 'continue', chatSessionId: 1 } as const;
  t.chat.send(AGENT, reply);
  expect(t.chat.deleteSession(AGENT, 1)).toMatchObject({ code: 'chat.session-busy' });
  await until(() => t.fake.run('run-2')?.watchers.length === 1);
  t.fake.finish('run-2');
  await until(() => summaries()[0]?.messageCount === 4);
  expect(t.chat.deleteSession(AGENT, 1).ok).toBeTrue();
  expect(t.chat.send(AGENT, reply)).toMatchObject({ code: 'chat.session-not-found' });
  expect(t.chat.page(AGENT, { limit: 10 }).messages).toEqual([]);
});
it('starts fresh after idle unless a user explicitly resumes', async () => {
  t = setupChat();
  await exchange('Sensitive');
  t.clock.advance(60 * 60 * 1000);
  t.chat.send(AGENT, {
    content: 'Fresh',
    mode: 'continue',
    chatSessionId: 1,
    explicitResume: false,
  });
  await until(() => t.fake.run('run-2')?.watchers.length === 1);
  expect(t.fake.run('run-2')?.prompt).toBe('Fresh');
  t.fake.finish('run-2');
  await until(() => summaries()[0]?.messageCount === 2);
  await exchange('Resumed', 1);
  expect(t.fake.calls).toContainEqual(
    expect.objectContaining({ op: 'dispatchFollowUp', sessionId: 'run-1' }),
  );
});

it('retains a waiting target across a restart and an unrelated session switch', async () => {
  t = setupChat();
  await exchange('First');
  await exchange('Other');
  t.runtime.statuses.set(AGENT, { state: 'stopped' });
  t.chat.send(AGENT, { mode: 'continue', chatSessionId: 1, content: 'Queued' });
  t = restartChat(t);
  expect(t.chat.state(AGENT)).toMatchObject({ value: { waiting: [{ chatSessionId: 1 }] } });
  t.runtime.runtime.dispatch(AGENT, { type: 'entryQueued', kind: 'message' });
  await until(() => t.fake.run('run-3')?.watchers.length === 1);
  expect(t.fake.calls).toContainEqual(
    expect.objectContaining({ op: 'dispatchFollowUp', sessionId: 'run-1', prompt: 'Queued' }),
  );
  t.fake.finish('run-3');
  await until(() => summaries()[0]?.messageCount === 4);
});

it('attributes delayed feedback to the old conversation while the newer one stays active', async () => {
  t = setupChat();
  await exchange('First');
  await exchange('Other');
  t.queue.enqueueFeedback({ agentId: AGENT, feedbackSession: 'chat:1', content: 'Child' });
  expect(t.chat.state(AGENT)).toMatchObject({
    value: { runningSessionId: null, waiting: [{ chatSessionId: 1 }] },
  });
  t.clock.advance(30_000);
  t.runtime.runtime.dispatch(AGENT, { type: 'entryQueued', kind: 'subagent' });
  await until(() => t.fake.run('run-3')?.watchers.length === 1);
  expect(t.chat.state(AGENT)).toMatchObject({ value: { chatSessionId: 2, runningSessionId: 1 } });
  t.fake.finish('run-3');
  await until(() => summaries()[0]?.messageCount === 4);
});
