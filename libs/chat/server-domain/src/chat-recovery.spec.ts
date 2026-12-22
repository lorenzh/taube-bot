import { afterEach, describe, expect, it } from 'bun:test';
import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import { STOP_GRACE_MS } from './chat.constants';
import { AGENT, setupChat, until, type ChatTest } from './testing/chat-test-setup';
import { followUpReceiptUnknown, requestStartUncertain } from './testing/fake-refusals';

let test: ChatTest;

afterEach(() => test.close());

const messages = (t: ChatTest) => t.chat.page(AGENT, { limit: 50 }).messages;
const answers = (t: ChatTest) => messages(t).filter((message) => message.role === 'agent');
const notices = (t: ChatTest) =>
  messages(t)
    .filter((message) => message.role === 'notice')
    .map(({ errorCode }) => errorCode);
const opsOf = (t: ChatTest, op: string) => t.fake.calls.filter((call) => call.op === op);
const RESTARTED = { state: 'ready', startId: 2, subagents: [], vaultRuns: 0 } as const;

function send(t: ChatTest, content: string, mode: 'continue' | 'new' = 'continue') {
  const sent = t.chat.send(AGENT, { content, mode });
  if (!sent.ok) throw new Error(sent.code);
  return sent.value.requestId;
}

async function answer(t: ChatTest, run: string, text: string) {
  await until(() => t.fake.run(run)?.watchers.length === 1);
  const before = answers(t).length;
  t.fake.say(run, text);
  t.fake.finish(run);
  await until(() => answers(t).length === before + 1);
}

/**
 * A first turn whose container exits: its run `run-1` still runs in Taube, unconfirmed. The
 * next message waits up to 30 s for that run's end before it may continue the session.
 */
async function waitingOnPreviousRun(t: ChatTest) {
  send(t, 'First');
  await until(() => t.fake.run('run-1')?.watchers.length === 1);
  t.runtime.runtime.dispatch(AGENT, { type: 'containerExited', startId: 1, cause: 'memory' });
  await until(() => answers(t).length === 1);
  t.runtime.statuses.set(AGENT, RESTARTED);
  const result = t.chat.send(AGENT, { chatSessionId: 1, content: 'Second', mode: 'continue' });
  if (!result.ok) throw Error(result.code);
  const second = result.value.requestId;
  await until(() => opsOf(t, 'waitForSession').length === 2);
  return second;
}

describe('the wait for the previous run (spec §10.2)', () => {
  it('§10.2: a previous run that ends during the 30 s wait is continued', async () => {
    test = setupChat();
    const second = await waitingOnPreviousRun(test);

    test.fake.finish('run-1', 'interrupted');
    await answer(test, 'run-2', 'Two.');

    expect(opsOf(test, 'dispatchFollowUp')).toMatchObject([
      { sessionId: 'run-1', requestId: second },
    ]);
    expect(notices(test)).toEqual([]);
  });

  it('§2.3: "Stopp" during the wait ends the turn at once, dispatches nothing and closes it done', async () => {
    test = setupChat();
    const second = await waitingOnPreviousRun(test);

    expect(test.chat.stop(AGENT).ok).toBe(true);
    await until(() => answers(test).length === 2);

    expect(answers(test).at(-1)).toMatchObject({ status: 'aborted', abortReason: 'user' });
    expect(test.queue.findByRequestId(second)?.status).toBe('done');
    expect(opsOf(test, 'dispatchNew')).toHaveLength(1);
    expect(opsOf(test, 'dispatchFollowUp')).toEqual([]);
  });
});

describe('lost dispatch receipts', () => {
  it('§10.2: a lost receipt is replayed with the same request ID before any fallback', async () => {
    test = setupChat({ taube: { loseReceipts: 1 } });

    const requestId = send(test, 'Hello');
    await answer(test, 'run-1', 'Hi.');

    expect(opsOf(test, 'dispatchNew')).toMatchObject([{ requestId }, { requestId }]);
    expect(test.fake.runs.size).toBe(1);
    expect(answers(test)).toMatchObject([{ status: 'complete', text: 'Hi.' }]);
  });

  it('§9.4: a follow-up whose receipt was lost still continues its session', async () => {
    test = setupChat();
    send(test, 'First');
    await answer(test, 'run-1', 'One.');
    test.fake.options.loseReceipts = 1;

    send(test, 'Second');
    await answer(test, 'run-2', 'Two.');

    expect(opsOf(test, 'dispatchFollowUp')).toHaveLength(2);
    expect(opsOf(test, 'dispatchNew')).toHaveLength(1);
    expect(notices(test)).toEqual([]);
  });

  it('§10.2: a receipt lost twice fails the turn visibly and starts no second run', async () => {
    test = setupChat({ taube: { loseReceipts: 2 } });

    const requestId = send(test, 'Hello');
    await until(() => answers(test).length === 1);

    expect(opsOf(test, 'dispatchNew')).toMatchObject([{ requestId }, { requestId }]);
    expect(test.fake.runs.size).toBe(1);
    expect(answers(test)).toMatchObject([
      { status: 'failed', errorCode: CHAT_ERROR.dispatchUncertain },
    ]);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('failed');
  });

  it.each([
    ['request_start_uncertain', requestStartUncertain],
    ['an unknown delivery (promptDelivered null)', followUpReceiptUnknown],
  ])(
    '§10.2: a follow-up refused with %s does not fall back to a new session',
    async (_, refusal) => {
      test = setupChat();
      send(test, 'First');
      await answer(test, 'run-1', 'One.');
      test.fake.taube.dispatchFollowUp = async () => refusal();

      const second = send(test, 'Second');
      await until(() => answers(test).length === 2);

      expect(opsOf(test, 'dispatchNew')).toHaveLength(1);
      expect(notices(test)).toEqual([]);
      expect(answers(test).at(-1)).toMatchObject({
        status: 'failed',
        errorCode: CHAT_ERROR.dispatchUncertain,
      });
      expect(test.queue.findByRequestId(second)?.status).toBe('failed');
    },
  );

  it('§10.2: a request ID conflict fails a new session instead of starting another run', async () => {
    test = setupChat({ taube: { dispatchRefusal: 'request_id_conflict' } });

    send(test, 'Hello');
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ errorCode: CHAT_ERROR.dispatchUncertain }]);
    expect(test.fake.runs.size).toBe(0);
  });

  it('§10.2: the fake answers like Taube: same job, same receipt; another job, a conflict', async () => {
    test = setupChat();
    const call = { agentId: AGENT, requestId: 'job-1', target: { backend: 'codex' } } as const;

    const first = await test.fake.taube.dispatchNew({ ...call, prompt: 'A' } as never);
    const again = await test.fake.taube.dispatchNew({ ...call, prompt: 'A' } as never);
    const other = await test.fake.taube.dispatchNew({ ...call, prompt: 'B' } as never);

    expect(again).toEqual(first);
    expect(other).toMatchObject({ ok: false, exitCode: 1, failureCode: 'request_id_conflict' });
  });
});

describe('broken turns and stops', () => {
  it('§9.4: an unexpected error stores a failed answer, ends the turn and stops the run', async () => {
    test = setupChat();
    test.fake.taube.waitForSession = () => Promise.reject(new Error('boom'));
    const readers: AbortSignal[] = [];
    const watch = test.fake.taube.watchDeltas;
    test.fake.taube.watchDeltas = (call, signal) => {
      if (signal !== undefined) readers.push(signal);
      return watch(call, signal);
    };

    const requestId = send(test, 'Hello');
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ status: 'failed', errorCode: CHAT_ERROR.turnFailed }]);
    expect(opsOf(test, 'stopSession')).toEqual([{ op: 'stopSession', sessionId: 'run-1' }]);
    expect(test.published.at(-1)).toMatchObject({ type: 'chat.turn', payload: { state: 'ended' } });
    expect(test.queue.findByRequestId(requestId)?.status).toBe('failed');
    expect(readers.length > 0 && readers.every((signal) => signal.aborted)).toBe(true);
    expect(test.runtime.runtime.status(AGENT).state).toBe('ready');
  });

  it('§2.3: a refused stop is tried once more', async () => {
    test = setupChat({ taube: { stopFails: 1 } });
    send(test, 'Hello');
    await until(() => test.fake.run('run-1')?.watchers.length === 1);

    test.chat.stop(AGENT);
    await until(() => answers(test).length === 1);

    expect(opsOf(test, 'stopSession')).toHaveLength(2);
    expect(notices(test)).toEqual([]);
  });

  it('§2.3: a stop refused twice shows a notice and ends the turn', async () => {
    test = setupChat({ taube: { stopFails: true } });
    send(test, 'Hello');
    await until(() => test.fake.run('run-1')?.watchers.length === 1);

    test.chat.stop(AGENT);
    await until(() => answers(test).length === 1);

    expect(notices(test)).toEqual([CHAT_ERROR.stopFailed]);
    expect(answers(test)).toMatchObject([{ status: 'aborted', abortReason: 'user' }]);
  });

  it('§2.3: the grace timer of a stop is cancelled once the run ended', async () => {
    test = setupChat();
    send(test, 'Hello');
    await until(() => test.fake.run('run-1')?.watchers.length === 1);
    const graceTimers: { cancelled: boolean }[] = [];
    const setTimer = test.clock.setTimer.bind(test.clock);
    test.clock.setTimer = (callback, delayMs) => {
      const timer = setTimer(callback, delayMs);
      if (delayMs !== STOP_GRACE_MS) return timer;
      const seen = { cancelled: false };
      graceTimers.push(seen);
      return { cancel: () => ((seen.cancelled = true), timer.cancel()) };
    };

    test.chat.stop(AGENT);
    await until(() => answers(test).length === 1);

    expect(graceTimers).toEqual([{ cancelled: true }]);
  });

  it('§9.4: a stopped run that Taube records as failed still shows "abgebrochen"', async () => {
    test = setupChat();
    send(test, 'Hello');
    await until(() => test.fake.run('run-1')?.watchers.length === 1);
    test.fake.taube.stopSession = async ({ sessionId }) => {
      test.fake.finish(sessionId, 'failed');
      return { ok: true, value: { sessionId, status: 'stopping' } };
    };

    test.chat.stop(AGENT);
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([
      { status: 'aborted', abortReason: 'user', errorCode: null },
    ]);
  });
});

describe('sessions and deletes', () => {
  it('§9.4: "Neu beginnen" applies to its own message, not to messages that waited before it', async () => {
    test = setupChat();
    send(test, 'First');
    await until(() => test.fake.run('run-1')?.watchers.length === 1);
    const waiting = send(test, 'Second');
    const fresh = send(test, 'Fresh', 'new');

    await answer(test, 'run-1', 'One.');
    await answer(test, 'run-2', 'Two.');
    await answer(test, 'run-3', 'Three.');

    expect(opsOf(test, 'dispatchFollowUp')).toMatchObject([{ requestId: waiting }]);
    expect(opsOf(test, 'dispatchNew').at(-1)).toMatchObject({ requestId: fresh });
  });

  it('§9.1: a turn scheduled before the delete began claims no entry after it', async () => {
    test = setupChat();
    send(test, 'First');
    await until(() => test.fake.run('run-1')?.watchers.length === 1);
    const waiting = send(test, 'Second');
    test.chat.onRuntimeEffect(AGENT, { type: 'runNextTurn' });

    test.chat.onAgentDeleted(AGENT);
    await until(() => answers(test).length === 1);
    await Bun.sleep(5);

    expect(test.queue.findByRequestId(waiting)?.status).toBe('waiting');
    expect(test.fake.runs.size).toBe(1);
  });

  it('§9.1: once the delete began the chat takes no message and runs no turn', async () => {
    test = setupChat();

    test.chat.onAgentDeleted(AGENT);

    expect(test.chat.send(AGENT, { content: 'Hi', mode: 'continue' })).toEqual({
      ok: false,
      code: CHAT_ERROR.agentDeleting,
    });
    test.chat.onRuntimeEffect(AGENT, { type: 'runNextTurn' });
    await Bun.sleep(5);
    expect(opsOf(test, 'dispatchNew')).toEqual([]);
  });
});
