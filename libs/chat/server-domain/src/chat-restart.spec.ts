import { afterEach, describe, expect, it } from 'bun:test';
import { createChatSessionRepository } from '@taube-bot/chat/server-data';
import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import type { RequestId } from '@taube-bot/shared/contracts';
import { TURN_TIME_LIMIT_MS } from './chat.constants';
import { AGENT, restartChat, setupChat, until, type ChatTest } from './testing/chat-test-setup';

let test: ChatTest;

afterEach(() => test.close());

const WORKING: ContainerStatus = { state: 'working', startId: 1, subagents: [], vaultRuns: 0 };
const STOPPED: ContainerStatus = { state: 'stopped' };
const MINUTE = 60_000;

const messages = (t: ChatTest) => t.chat.page(AGENT, { limit: 50 }).messages;
const answers = (t: ChatTest) => messages(t).filter((message) => message.role === 'agent');
const opsOf = (t: ChatTest, op: string) => t.fake.calls.filter((call) => call.op === op);
const dispatches = (t: ChatTest) =>
  t.fake.calls.filter(({ op }) => op === 'dispatchNew' || op === 'dispatchFollowUp');
const runtimeEvents = (t: ChatTest) => t.runtime.events.map(({ event }) => event.type);

function send(t: ChatTest, content: string) {
  const sent = t.chat.send(AGENT, { content, mode: 'continue' });
  if (!sent.ok) throw new Error(sent.code);
  return sent.value.requestId;
}

/** A turn whose run `run-1` runs in Taube and has said `Hel` so far. */
async function turnRunning(t: ChatTest) {
  const requestId = send(t, 'Hello');
  await until(() => t.fake.run('run-1')?.watchers.length === 1);
  t.fake.say('run-1', 'Hel');
  return requestId;
}

/** The server restarts; the container reconcile has already set the agent's state. */
async function restart(status: ContainerStatus = WORKING) {
  test = restartChat(test, { status });
  await test.chat.reconcile(Promise.resolve());
}

/** The server stopped after the claim, before the dispatch was recorded or sent. */
function claimedOnly(t: ChatTest): RequestId {
  const queued = t.queue.enqueue({ agentId: AGENT, kind: 'message', content: 'Hello' });
  if (!queued.ok) throw new Error(queued.code);
  t.queue.claimNext(AGENT, { containerRunning: true });
  return queued.value.requestId;
}

/** The run of the entry as recorded before its dispatch, without a receipt. */
function recordedRun(t: ChatTest, requestId: RequestId) {
  const sessions = createChatSessionRepository(t.db);
  const startedAt = t.clock.now().toISOString();
  const session = sessions.insertSession({ agentId: AGENT, backend: 'codex', startedAt });
  sessions.insertRun({
    ...{ chatSessionId: session.id, agentId: AGENT, queueRequestId: requestId },
    ...{ taubeRequestId: requestId, taubeSessionId: null, startId: 1, ended: false },
    createdAt: startedAt,
  });
}

describe('restart during a turn (spec §2.4 step 3)', () => {
  it('§2.4: the complete answer of a run that goes on appears exactly once', async () => {
    test = setupChat();
    const requestId = await turnRunning(test);

    await restart();
    await until(() => test.fake.run('run-1')?.watchers.length === 1);
    test.fake.say('run-1', 'lo.');
    test.fake.finish('run-1');
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ text: 'Hello.', status: 'complete' }]);
    expect(messages(test).filter(({ role }) => role === 'user')).toHaveLength(1);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('done');
    expect(dispatches(test)).toHaveLength(1);
    expect(runtimeEvents(test)).toEqual(['turnEnded']);
  });

  it('§2.4: a run that ended while the server was down is stored with its result once', async () => {
    test = setupChat();
    const requestId = await turnRunning(test);
    test.fake.say('run-1', 'lo.');
    test.fake.finish('run-1');

    await restart();
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ text: 'Hello.', status: 'complete' }]);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('done');
    expect(createChatSessionRepository(test.db).runsOfEntry(requestId)).toMatchObject([
      { ended: true },
    ]);
  });

  it('§2.4: a run whose receipt never arrived is found by its request ID', async () => {
    test = setupChat();
    const requestId = await turnRunning(test);
    // The server stopped after Taube registered the run, before it stored the receipt.
    test.db.$client.run('UPDATE chat_runs SET taube_session_id = NULL');
    test.db.$client.run('UPDATE queue SET taube_session_id = NULL');

    await restart();
    await until(() => test.fake.run('run-1')?.watchers.length === 1);
    test.fake.finish('run-1');
    await until(() => answers(test).length === 1);

    expect(opsOf(test, 'listSessions')).toHaveLength(1);
    expect(test.queue.findByRequestId(requestId)).toMatchObject({
      status: 'done',
      taubeSessionId: 'run-1',
    });
    expect(dispatches(test)).toHaveLength(1);
  });

  it('§2.4: a request Taube does not list fails without a second dispatch', async () => {
    test = setupChat();
    const requestId = claimedOnly(test);
    // The server stopped while the dispatch ran; Taube never registered the request.
    recordedRun(test, requestId);

    await restart();
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([
      { status: 'failed', errorCode: 'chat.dispatch-uncertain' },
    ]);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('failed');
    expect(dispatches(test)).toEqual([]);
    expect(runtimeEvents(test)).toEqual(['turnEnded']);
  });

  it('§2.4: when Taube cannot be asked, the turn fails after three tries and sends nothing', async () => {
    test = setupChat({ taube: { listFails: true } });
    const requestId = await turnRunning(test);
    test.db.$client.run('UPDATE chat_runs SET taube_session_id = NULL');
    test.db.$client.run('UPDATE queue SET taube_session_id = NULL');

    test = restartChat(test, { status: WORKING });
    const reconciled = test.chat.reconcile(Promise.resolve());
    await until(() => opsOf(test, 'listSessions').length === 1);
    test.clock.advance(5_000);
    await until(() => opsOf(test, 'listSessions').length === 2);
    test.clock.advance(5_000);
    await reconciled;
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ errorCode: 'chat.dispatch-uncertain' }]);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('failed');
    expect(dispatches(test)).toHaveLength(1);
  });

  it('§2.4: an entry claimed but never dispatched runs its turn after the restart', async () => {
    test = setupChat();
    const requestId = claimedOnly(test);

    await restart();
    await until(() => test.fake.run('run-1')?.watchers.length === 1);
    test.fake.say('run-1', 'Hi.');
    test.fake.finish('run-1');
    await until(() => answers(test).length === 1);

    expect(dispatches(test).at(-1)).toMatchObject({ op: 'dispatchNew', requestId });
    expect(answers(test)).toMatchObject([{ text: 'Hi.', status: 'complete' }]);
  });

  it('§2.4: a turn whose container is gone shows "abgebrochen" and asks Taube nothing', async () => {
    test = setupChat();
    const requestId = await turnRunning(test);
    const callsBefore = test.fake.calls.length;

    await restart(STOPPED);
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ status: 'aborted', abortReason: 'container-exited' }]);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('failed');
    expect(test.fake.calls.length).toBe(callsBefore);
    expect(runtimeEvents(test)).toEqual([]);
  });
});

describe('after the restart', () => {
  it('§2.4: a message sent meanwhile follows the recovered run only after its end', async () => {
    test = setupChat();
    await turnRunning(test);
    await restart();
    await until(() => test.fake.run('run-1')?.watchers.length === 1);

    const second = send(test, 'Second');
    await Bun.sleep(5);
    expect(dispatches(test)).toHaveLength(1);
    test.fake.finish('run-1');
    await until(() => test.fake.run('run-2')?.watchers.length === 1);

    expect(dispatches(test).at(-1)).toMatchObject({
      op: 'dispatchFollowUp',
      sessionId: 'run-1',
      requestId: second,
    });
  });

  it('§2.4: no turn is claimed before the reconcile has run', async () => {
    test = setupChat();
    await turnRunning(test);
    const callsBefore = test.fake.calls.length;
    test = restartChat(test, { status: WORKING });
    let containersDone = () => undefined as void;
    const containers = new Promise<void>((resolve) => (containersDone = resolve));
    const reconciled = test.chat.reconcile(containers);
    test.chat.onRuntimeEffect(AGENT, { type: 'runNextTurn' });
    await Bun.sleep(5);
    expect(test.fake.calls.length).toBe(callsBefore);

    containersDone();
    await reconciled;
    await until(() => test.fake.run('run-1')?.watchers.length === 1);
    expect(dispatches(test)).toHaveLength(1);
  });

  it('§2.3: "Stopp" stops a recovered turn', async () => {
    test = setupChat();
    await turnRunning(test);
    await restart();
    await until(() => test.fake.run('run-1')?.watchers.length === 1);

    expect(test.chat.stop(AGENT).ok).toBe(true);
    await until(() => answers(test).length === 1);

    expect(opsOf(test, 'stopSession')).toHaveLength(1);
    expect(answers(test)).toMatchObject([{ status: 'aborted', abortReason: 'user' }]);
  });

  it('§2.1: the turn time limit of a recovered turn counts from its dispatch', async () => {
    test = setupChat();
    await turnRunning(test);
    test.clock.advance(TURN_TIME_LIMIT_MS - MINUTE);
    await restart();
    await until(() => test.fake.run('run-1')?.watchers.length === 1);

    test.clock.advance(MINUTE);
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ status: 'aborted', abortReason: 'time-limit' }]);
  });
});
