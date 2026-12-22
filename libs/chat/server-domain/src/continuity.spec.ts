import { expect, it } from 'bun:test';
import { setupChat, AGENT, until } from './testing/chat-test-setup';

async function exchange(t: ReturnType<typeof setupChat>) {
  for (const [index, id] of [undefined, undefined, 1].entries()) {
    const sent = t.chat.send(AGENT, {
      content: 'Topic ' + index,
      mode: id ? 'continue' : 'new',
      chatSessionId: id,
    });
    expect(sent.ok).toBeTrue();
    const run = 'run-' + (index + 1);
    await until(() => t.fake.run(run)?.watchers.length === 1);
    t.fake.say(run, 'Yes');
    t.fake.finish(run);
    await until(() => t.chat.page(AGENT, { limit: 10 }).messages.length === (index + 1) * 2);
  }
}
function verifyDelivery(t: ReturnType<typeof setupChat>) {
  const page = t.chat.page(AGENT, { limit: 2 });
  const single = t.chat.message(AGENT, 5);
  expect(single.ok && single.value.section).toEqual(page.messages[0]?.section);
  expect(
    t.published.filter((event) => event.type === 'chat.message').at(-2)?.payload,
  ).toMatchObject({ message: { id: 5, section: page.messages[0]?.section } });
}
it('keeps the previous section anchor when a resumed section starts on a page boundary', async () => {
  const t = setupChat();
  try {
    await exchange(t);
    const page = t.chat.page(AGENT, { limit: 2 });
    expect(page.messages[0]?.section).toEqual({ title: 'Topic 0', previousMessageId: 2 });
    expect(page.messages[1]?.section).toBeUndefined();
    verifyDelivery(t);
    expect(t.chat.sessions(AGENT, 0).sessions[0]?.sectionCount).toBe(2);
    expect(t.chat.deleteSession(AGENT, 2).ok).toBeTrue();
    expect(t.chat.page(AGENT, { limit: 2 }).messages[0]?.section).toEqual(
      page.messages[0]?.section,
    );
    expect(t.chat.sessions(AGENT, 0).sessions[0]?.sectionCount).toBe(2);
  } finally {
    t.close();
  }
});
