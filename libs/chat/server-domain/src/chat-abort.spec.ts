import { afterEach, describe, expect, it } from 'bun:test';
import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import { LAUNCHER_ERROR } from '@taube-bot/platform/launcher-contracts';
import { STOP_GRACE_MS, TURN_TIME_LIMIT_MS } from './chat.constants';
import { AGENT, setupChat, until, type ChatTest } from './testing/chat-test-setup';

let test: ChatTest;

afterEach(() => test.close());

const answers = (t: ChatTest) =>
  t.chat.page(AGENT, { limit: 50 }).messages.filter((message) => message.role === 'agent');
const opsOf = (t: ChatTest, op: string) => t.fake.calls.filter((call) => call.op === op);
const runtimeEvents = (t: ChatTest) => t.runtime.events.map(({ event }) => event.type);

/** Starts a turn and lets the agent write `text` without finishing. */
async function runningTurn(t: ChatTest, text = 'Half an ans') {
  const sent = t.chat.send(AGENT, { content: 'Explain', mode: 'continue' });
  if (!sent.ok) throw new Error(sent.code);
  await until(() => t.fake.run('run-1')?.watchers.length === 1);
  t.fake.say('run-1', text);
  await until(() => t.published.some(({ payload }) => JSON.stringify(payload).includes(text)));
  return sent.value.requestId;
}

describe('chat aborts', () => {
  it('§11.6: completion after a real turn notifies once', async () => {
    const events: string[] = [];
    test = setupChat({ onAnswer: (_agent, kind) => events.push(kind) });
    await runningTurn(test);
    test.fake.finish('run-1');
    await until(() => answers(test).length === 1);
    expect(events).toEqual(['finished']);
  });
  it('§11.6: a refused login becomes a chat hint and a login notification', async () => {
    const events: string[] = [];
    test = setupChat({
      taube: { authRequired: true },
      onAnswer: (_agent, kind) => events.push(kind),
    });
    test.chat.send(AGENT, { content: 'Hello', mode: 'continue' });
    await until(() => answers(test).length === 1);
    expect(answers(test)[0]?.errorCode).toBe(CHAT_ERROR.loginExpired);
    expect(events).toEqual(['loginExpired']);
  });
  it('§2.3: "Stopp" stops the run, keeps the text so far and runs the waiting message next', async () => {
    test = setupChat();
    const first = await runningTurn(test);
    test.chat.send(AGENT, { content: 'Next', mode: 'continue' });

    expect(test.chat.stop(AGENT)).toEqual({ ok: true, value: undefined });
    await until(() => opsOf(test, 'dispatchFollowUp').length === 1);

    expect(opsOf(test, 'stopSession')).toEqual([{ op: 'stopSession', sessionId: 'run-1' }]);
    expect(answers(test)).toMatchObject([
      { requestId: first, status: 'aborted', abortReason: 'user', text: 'Half an ans' },
    ]);
    expect(test.queue.findByRequestId(first)?.status).toBe('done');
    expect(runtimeEvents(test)).not.toContain('turnEnded');
  });

  it('§2.3: "Stopp" without a running turn is refused', () => {
    test = setupChat();

    expect(test.chat.stop(AGENT)).toEqual({ ok: false, code: CHAT_ERROR.noTurnRunning });
  });

  it('§2.4: after 2 h a turn is aborted and shows "abgebrochen (Zeitlimit)"', async () => {
    test = setupChat();
    const requestId = await runningTurn(test);

    test.clock.advance(TURN_TIME_LIMIT_MS - 1);
    expect(opsOf(test, 'stopSession')).toEqual([]);
    test.clock.advance(1);
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ status: 'aborted', abortReason: 'time-limit' }]);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('done');
    expect(test.runtime.events.at(-1)?.event).toMatchObject({
      type: 'turnAborted',
      reason: 'time-limit',
    });
  });

  it('§2.3: a stop Taube refuses still ends the turn as aborted', async () => {
    test = setupChat({ taube: { stopFails: true } });
    await runningTurn(test);

    test.chat.stop(AGENT);
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ status: 'aborted', abortReason: 'user' }]);
  });

  it('§2.3: a run that ignores the stop ends the turn after the grace time', async () => {
    test = setupChat();
    await runningTurn(test);
    test.fake.taube.stopSession = async ({ sessionId }) => ({
      ok: true,
      value: { sessionId, status: 'stopping' },
    });

    test.chat.stop(AGENT);
    await until(() => opsOf(test, 'waitForSession').length === 1);
    test.clock.advance(STOP_GRACE_MS);
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ status: 'aborted', text: 'Half an ans' }]);
  });

  it('§2.4: a container that exits during a turn leaves the answer "abgebrochen" with its text', async () => {
    test = setupChat();
    const requestId = await runningTurn(test);

    test.runtime.runtime.dispatch(AGENT, {
      type: 'containerExited',
      startId: 1,
      cause: 'container-exited',
    });
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([
      { status: 'aborted', abortReason: 'container-exited', text: 'Half an ans' },
    ]);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('failed');
    expect(runtimeEvents(test)).not.toContain('turnEnded');
  });

  it('§10.2: never sends a follow-up with a request ID to a run that still runs', async () => {
    test = setupChat();
    await runningTurn(test);
    test.runtime.runtime.dispatch(AGENT, { type: 'containerExited', startId: 1, cause: 'memory' });
    await until(() => answers(test).length === 1);
    const restarted = { state: 'ready', startId: 2, subagents: [], vaultRuns: 0 } as const;
    test.runtime.statuses.set(AGENT, restarted);

    test.chat.send(AGENT, { chatSessionId: 1, content: 'Again', mode: 'continue' });
    await until(() => opsOf(test, 'waitForSession').length === 2);
    test.clock.advance(30_000);
    await until(() => opsOf(test, 'dispatchNew').length === 2);

    expect(opsOf(test, 'dispatchFollowUp')).toEqual([]);
    expect(test.chat.page(AGENT, { limit: 50 }).messages.at(-1)).toMatchObject({
      role: 'notice',
      errorCode: CHAT_ERROR.continueFailed,
    });
  });

  it('§2.3: a failed dispatch fails the message and frees the agent', async () => {
    test = setupChat({ taube: { dispatchFailure: LAUNCHER_ERROR.containerNotRunning } });

    const sent = test.chat.send(AGENT, { content: 'Hello', mode: 'continue' });
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([
      { status: 'failed', errorCode: CHAT_ERROR.dispatchFailed },
    ]);
    expect(sent.ok && test.queue.findByRequestId(sent.value.requestId)?.status).toBe('failed');
    expect(test.runtime.runtime.status(AGENT).state).toBe('ready');
  });

  it('§10.2: refuses a dispatch when a later probe lost the required mode', async () => {
    test = setupChat({ modeMissing: true });
    test.chat.send(AGENT, { content: 'Hello', mode: 'continue' });
    await until(() => answers(test).length === 1);
    expect(answers(test)[0]?.errorCode).toBe(CHAT_ERROR.sessionModeMissing);
    expect(opsOf(test, 'dispatchNew')).toEqual([]);
  });

  it('§10.2: a Grok agent without a session mode fails its turn instead of dispatching', async () => {
    test = setupChat({ agent: { backend: 'grok' } });

    test.chat.send(AGENT, { content: 'Hello', mode: 'continue' });
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([
      { status: 'failed', errorCode: CHAT_ERROR.sessionModeMissing },
    ]);
    expect(opsOf(test, 'dispatchNew')).toEqual([]);
  });

  it('§9.1: deleting the agent ends its turn and closes its session', async () => {
    test = setupChat();
    await runningTurn(test);

    test.chat.onAgentDeleted(AGENT);
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ status: 'aborted' }]);
    expect(runtimeEvents(test)).not.toContain('turnEnded');
    expect(test.chat.state(AGENT)).toMatchObject({ ok: true, value: { chatSessionId: null } });
  });
});
it('reports ambiguous authentication or MCP failures on dispatch', async () => {
  test = setupChat({ taube: { mcpRefused: true } });
  test.chat.send(AGENT, { content: 'Hello', mode: 'continue' });
  await until(() => answers(test).length === 1);
  expect(answers(test)[0]?.errorCode).toBe('chat.memory-registration-failed');
});
it('does not silently retry a rejected MCP follow-up as a fresh conversation', async () => {
  test = setupChat();
  await runningTurn(test);
  test.fake.finish('run-1');
  await until(() => answers(test).length === 1);
  test.chat.send(AGENT, { content: 'Follow', mode: 'continue' });
  await until(() => test.fake.run('run-2')?.watchers.length === 1);
  test.fake.rejectMemoryTools('run-2');
  await until(() => answers(test).length === 2 || opsOf(test, 'dispatchNew').length > 1);
  expect(opsOf(test, 'dispatchNew')).toHaveLength(1);
  expect(answers(test)[1]?.errorCode).toBe('chat.memory-registration-failed');
});
