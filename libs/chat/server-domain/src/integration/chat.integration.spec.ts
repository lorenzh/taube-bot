import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test';
import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import { startLocalTaube, type LocalTaube } from '@taube-bot/platform/taube-testing';
import { AGENT } from '../testing/chat-test-setup';
import { eventually, setupRealChat, type RealChat } from '../testing/real-chat-setup';
import {
  RUNNING_PROMPT,
  SLOW_SCENARIOS,
  answers,
  dispatched,
  messages,
  notices,
  send,
} from './real-helpers';

// Spec §13: the chat against the real Taube CLI with its test adapter `taube-test-acp`.

let local: LocalTaube;
let test: RealChat;

beforeAll(async () => {
  local = await startLocalTaube({ scenarios: SLOW_SCENARIOS });
});
afterAll(() => local.close());
afterEach(() => {
  local.route();
  test?.close();
});

describe('chat with the real Taube', () => {
  it('§9.4: a message runs as a detached turn and its answer is stored once', async () => {
    test = setupRealChat(local);

    const requestId = send(test, 'Summarize the notes');
    await eventually(() => answers(test).length === 1);

    expect(messages(test)).toMatchObject([
      { role: 'user', text: 'Summarize the notes', status: 'complete' },
      { role: 'agent', text: 'test-acp: Summarize the notes', status: 'complete', turnNumber: 1 },
    ]);
    const deltas = test.published.filter(({ type }) => type === 'chat.delta');
    expect(deltas.length).toBeGreaterThan(0);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('done');
    const listed = await local.client.listSessions({ agentId: AGENT });
    const runs = listed.ok ? listed.value.filter((run) => run.requestId === requestId) : [];
    expect(runs.map(({ status }) => status)).toEqual(['completed']);
  });

  it('§9.4: a follow-up Taube cannot load starts anew with the handover and a notice', async () => {
    test = setupRealChat(local);
    send(test, 'First');
    await eventually(() => answers(test).length === 1);

    send(test, 'Second');
    await eventually(() => answers(test).length === 2);

    expect(notices(test)).toEqual([CHAT_ERROR.continueFailed]);
    const last = answers(test).at(-1);
    expect(last).toMatchObject({ status: 'complete', turnNumber: 1 });
    expect(last?.text).toStartWith('test-acp: ');
    expect(last?.text).toContain('test-acp: First');
    expect(last?.text).toEndWith('Second');
    const listed = await local.client.listSessions({ agentId: AGENT });
    const failures = listed.ok ? listed.value.map(({ failure }) => failure?.code) : [];
    expect(failures).toContain('load_unsupported');
  });

  it('isolates an older conversation when the real adapter requires a fallback', async () => {
    test = setupRealChat(local);
    send(test, 'Original');
    await eventually(() => answers(test).length === 1);
    const chatSessionId = answers(test)[0]?.chatSessionId;
    expect(chatSessionId).toBeDefined();
    test.chat.send(AGENT, { content: 'Unrelated', mode: 'new' });
    await eventually(() => answers(test).length === 2);
    expect(answers(test)[1]?.text).toBe('test-acp: Unrelated');
    test.chat.send(AGENT, { content: 'Resume', mode: 'continue', chatSessionId });
    await eventually(() => answers(test).length === 3);
    const last = answers(test)[2];
    expect(last?.chatSessionId).toBe(chatSessionId);
    expect(last?.text).toContain('Original');
    expect(last?.text).not.toContain('Unrelated');
    expect(last?.text).toEndWith('Resume');
  });

  it('§11: "Stopp" ends a running turn as "abgebrochen" and Taube interrupts the run', async () => {
    local.route('stuck');
    test = setupRealChat(local);
    const requestId = send(test, RUNNING_PROMPT);
    await eventually(() => dispatched(test, requestId));

    expect(test.chat.stop(AGENT).ok).toBe(true);
    await eventually(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ status: 'aborted', abortReason: 'user' }]);
    const running = await local.client.listSessions({ agentId: AGENT, status: 'running' });
    expect(running.ok && running.value).toEqual([]);
  });
});
