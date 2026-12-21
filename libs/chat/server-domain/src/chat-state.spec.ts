import { afterEach, describe, expect, it } from 'bun:test';
import {
  CHAT_ERROR,
  CHAT_EVENT_TEXT_MAX_CHARS,
  CHAT_EVENTS,
  CHAT_STATE_WAITING_MAX,
} from '@taube-bot/chat/contracts';
import { MAX_EVENT_MESSAGE_BYTES } from '@taube-bot/platform/realtime/contracts';
import { AgentId } from '@taube-bot/shared/contracts';
import { AGENT, setupChat, until, type ChatTest } from './testing/chat-test-setup';

let test: ChatTest;

afterEach(() => test.close());

const MINUTE = 60_000;
const answers = (t: ChatTest) =>
  t.chat.page(AGENT, { limit: 50 }).messages.filter((message) => message.role === 'agent');

/** Answers stored so far, counted from the events: a page holds only 50 messages. */
const answerCount = (t: ChatTest) =>
  t.published.filter(
    ({ type, payload }) =>
      type === 'chat.message' && JSON.stringify(payload).includes('"role":"agent"'),
  ).length;

async function answered(t: ChatTest, content: string, answer = 'Ok.') {
  const before = answerCount(t);
  t.chat.send(AGENT, { content, mode: 'continue' });
  const id = `run-${before + 1}`;
  await until(() => t.fake.run(id)?.watchers.length === 1);
  t.fake.say(id, answer);
  t.fake.finish(id);
  await until(() => answerCount(t) === before + 1);
}

const paused = (t: ChatTest) => {
  const state = t.chat.state(AGENT);
  return state.ok && state.value.paused;
};

describe('chat state', () => {
  it('E4: the last message older than the idle time is a pause', async () => {
    test = setupChat({ agent: { idleMinutes: 5 } });
    await answered(test, 'Hello');

    test.clock.advance(5 * MINUTE - 1);
    expect(paused(test)).toBe(false);
    test.clock.advance(1);
    expect(paused(test)).toBe(true);
  });

  it('E4: a container stopped or started anew since the last message is a pause', async () => {
    test = setupChat();
    await answered(test, 'Hello');

    test.runtime.statuses.set(AGENT, { state: 'stopped' });
    expect(paused(test)).toBe(true);
    test.runtime.statuses.set(AGENT, { state: 'ready', startId: 2, subagents: [], vaultRuns: 0 });
    expect(paused(test)).toBe(true);
  });

  it('§9.4: after "Neue Session" no session is open and no pause is offered', async () => {
    test = setupChat();
    await answered(test, 'Hello');
    test.clock.advance(60 * MINUTE);

    expect(test.chat.startNewSession(AGENT)).toEqual({ ok: true, value: undefined });

    expect(test.chat.state(AGENT)).toMatchObject({
      ok: true,
      value: { paused: false, chatSessionId: null },
    });
  });

  it('§11.1: pages the history 50 messages at a time, newest page first', async () => {
    test = setupChat();
    for (let index = 0; index < 26; index += 1) await answered(test, `Q${index}`);

    const newest = test.chat.page(AGENT, { limit: 50 });
    const older = test.chat.page(AGENT, { limit: 50, before: newest.nextBefore ?? 0 });

    expect(newest.messages).toHaveLength(50);
    expect(newest.messages[0]?.text).toBe('Q1');
    expect(older).toMatchObject({ messages: [{ text: 'Q0' }, { text: 'Ok.' }], nextBefore: null });
  });

  it('§11.5: an answer too long for one event goes out without its text', async () => {
    test = setupChat();
    const long = 'z'.repeat(CHAT_EVENT_TEXT_MAX_CHARS + 1);

    await answered(test, 'Write a lot', long);

    const event = test.published.filter(({ type }) => type === 'chat.message').at(-1);
    expect(event?.payload).toMatchObject({ message: { text: '' }, textOmitted: true });
    expect(answers(test)[0]?.text).toBe(long);
  });

  it('§11.5: a delta piece fits one realtime event even when every character is escaped', () => {
    const payload = CHAT_EVENTS['chat.delta'].parse({
      agentId: AGENT,
      requestId: 'req-1',
      append: '\u0001'.repeat(CHAT_EVENT_TEXT_MAX_CHARS),
      reset: false,
    });
    const message = JSON.stringify({ kind: 'event', seq: 1e12, type: 'chat.delta', payload });

    expect(Buffer.byteLength(message)).toBeLessThan(MAX_EVENT_MESSAGE_BYTES);
  });

  it('§9.4: a message for an unknown agent is refused', () => {
    test = setupChat();

    expect(test.chat.send(AgentId.parse('ghost'), { content: 'Hi', mode: 'continue' })).toEqual({
      ok: false,
      code: CHAT_ERROR.agentNotFound,
    });
  });

  it('§11.1: the state lists at most 20 waiting messages and counts all of them', async () => {
    test = setupChat();
    for (let index = 0; index < 25; index += 1) {
      test.chat.send(AGENT, { content: `Message ${index}`, mode: 'continue' });
    }
    await until(() => test.fake.run('run-1') !== undefined);

    const state = test.chat.state(AGENT);

    expect(state.ok && state.value.waiting).toHaveLength(CHAT_STATE_WAITING_MAX);
    expect(state.ok && state.value.waitingTotal).toBe(24);
  });

  it('§2.1: the state tells when no container can start, so messages do not wait silently', () => {
    test = setupChat({ containersAvailable: false });

    expect(test.chat.state(AGENT)).toMatchObject({
      ok: true,
      value: { containersAvailable: false },
    });
  });

  it('§11.1: the state carries the container with its start phase and sub-agents', () => {
    test = setupChat({
      status: { state: 'starting', phase: 'setup-agent', attempt: 0, startId: 1 },
    });
    expect(test.chat.state(AGENT)).toMatchObject({
      ok: true,
      value: { container: { state: 'starting', phase: 'setup-agent' }, setupOutput: [] },
    });

    test.runtime.statuses.set(AGENT, {
      state: 'working',
      startId: 1,
      subagents: ['sub-1', 'sub-2'] as never,
      vaultRuns: 0,
    });
    expect(test.chat.state(AGENT)).toMatchObject({
      ok: true,
      value: { container: { state: 'working', subagents: 2, phase: null, cause: null } },
    });
  });

  it('§2.2: a failed container shows its cause and the last setup output, and only then', () => {
    test = setupChat({
      status: { state: 'error', cause: 'setup-agent', during: 'start', nextAttempt: null },
    });
    test.runtime.setupOutputs.set(AGENT, ['npm ERR! synthetic failure']);

    expect(test.chat.state(AGENT)).toMatchObject({
      ok: true,
      value: {
        container: { state: 'error', cause: 'setup-agent', during: 'start' },
        setupOutput: ['npm ERR! synthetic failure'],
      },
    });

    test.runtime.statuses.set(AGENT, { state: 'ready', startId: 2, subagents: [], vaultRuns: 0 });
    expect(test.chat.state(AGENT)).toMatchObject({ ok: true, value: { setupOutput: [] } });
  });

  it('§2.2: a crashed container shows its cause but not the output of the setup that worked', () => {
    test = setupChat({
      status: { state: 'error', cause: 'container-exited', during: 'run', nextAttempt: null },
    });
    test.runtime.setupOutputs.set(AGENT, ['npm notice synthetic success']);

    expect(test.chat.state(AGENT)).toMatchObject({
      ok: true,
      value: { container: { state: 'error', during: 'run' }, setupOutput: [] },
    });
  });

  it('§2.1: "Erneut versuchen" sends the retry event to the container control', () => {
    test = setupChat({
      status: { state: 'error', cause: 'container-exited', during: 'run', nextAttempt: null },
    });

    expect(test.chat.retry(AGENT)).toEqual({ ok: true, value: undefined });

    expect(test.runtime.events.map(({ event }) => event.type)).toEqual(['retryRequested']);
    expect(test.runtime.statuses.get(AGENT)).toMatchObject({ state: 'starting' });
    expect(test.chat.retry(AgentId.parse('ghost'))).toEqual({
      ok: false,
      code: CHAT_ERROR.agentNotFound,
    });
  });

  it('§9.1: no retry once the agent is being deleted, so no container starts during it', () => {
    test = setupChat({
      status: { state: 'error', cause: 'container-exited', during: 'run', nextAttempt: null },
    });
    test.chat.onAgentDeleted(AGENT);

    expect(test.chat.retry(AGENT)).toEqual({ ok: false, code: CHAT_ERROR.agentDeleting });
    expect(test.runtime.events).toEqual([]);
  });

  it('§11.1: a changed container status goes out as an event for the app', () => {
    test = setupChat();

    test.chat.onContainerStatus(AGENT, {
      state: 'starting',
      phase: 'taube-config',
      attempt: 0,
      startId: 3,
    });

    expect(test.published.at(-1)).toEqual({
      type: 'chat.container',
      payload: {
        agentId: AGENT,
        container: {
          state: 'starting',
          phase: 'taube-config',
          cause: null,
          during: null,
          subagents: 0,
        },
      },
    });
  });
});
