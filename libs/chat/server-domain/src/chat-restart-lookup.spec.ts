import { afterEach, describe, expect, it } from 'bun:test';
import { REQUEST_LOOKUP } from './chat.constants';
import { restartChat, setupChat, until, type ChatTest } from './testing/chat-test-setup';
import {
  answers,
  claimedOnly,
  dispatches,
  listTimes,
  opsOf,
  recordedRun,
  runtimeEvents,
  turnRunning,
  WORKING,
} from './testing/restart-helpers';

let test: ChatTest;

afterEach(() => test.close());

/** The server stopped after Taube registered the run, before it stored the receipt. */
function receiptLost(t: ChatTest) {
  t.db.$client.run('UPDATE chat_runs SET taube_session_id = NULL');
  t.db.$client.run('UPDATE queue SET taube_session_id = NULL');
}

describe('looking up a request after the restart (spec §2.4 step 2)', () => {
  it('§2.4: a run that registers after the first list is followed as usual', async () => {
    test = setupChat();
    const requestId = claimedOnly(test);
    recordedRun(test, requestId);

    test = restartChat(test, { status: WORKING });
    await test.chat.reconcile(Promise.resolve());
    await listTimes(test, 1);
    // The old process's dispatch reaches Taube only now.
    const run = test.fake.register(requestId, 'Hello');
    await listTimes(test, 2);
    await until(() => run.watchers.length === 1);
    test.fake.say(run.id, 'Late.');
    test.fake.finish(run.id);
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ text: 'Late.', status: 'complete' }]);
    expect(test.queue.findByRequestId(requestId)).toMatchObject({
      status: 'done',
      taubeSessionId: run.id,
    });
    expect(dispatches(test)).toEqual([]);
  });

  it('§2.4: a request Taube never lists fails after the last lookup without a dispatch', async () => {
    test = setupChat();
    const requestId = claimedOnly(test);
    // The server stopped while the dispatch ran; Taube never registered the request.
    recordedRun(test, requestId);

    test = restartChat(test, { status: WORKING });
    await test.chat.reconcile(Promise.resolve());
    await listTimes(test, REQUEST_LOOKUP.attempts);
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([
      { status: 'failed', errorCode: 'chat.dispatch-uncertain' },
    ]);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('failed');
    expect(dispatches(test)).toEqual([]);
    expect(runtimeEvents(test)).toEqual(['turnEnded']);
  });

  it('§2.4: when Taube cannot be asked, the turn fails after the last lookup and sends nothing', async () => {
    test = setupChat({ taube: { listFails: true } });
    const requestId = await turnRunning(test);
    receiptLost(test);

    test = restartChat(test, { status: WORKING });
    await test.chat.reconcile(Promise.resolve());
    await listTimes(test, REQUEST_LOOKUP.attempts);
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ errorCode: 'chat.dispatch-uncertain' }]);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('failed');
    expect(opsOf(test, 'listSessions')).toHaveLength(REQUEST_LOOKUP.attempts);
    expect(dispatches(test)).toHaveLength(1);
  });
});

describe('a reconcile that breaks (spec §2.4)', () => {
  it('§2.4: the sent entries are recovered even when the container reconcile rejects', async () => {
    test = setupChat();
    const requestId = await turnRunning(test);

    test = restartChat(test, { status: WORKING });
    await test.chat.reconcile(Promise.reject(new Error('the launcher broke')));
    await until(() => test.fake.run('run-1')?.watchers.length === 1);
    test.fake.say('run-1', 'lo.');
    test.fake.finish('run-1');
    await until(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ text: 'Hello.', status: 'complete' }]);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('done');
  });

  it('§2.4: a lookup that throws fails its entry and ends the turn', async () => {
    test = setupChat({ taube: { listThrows: true } });
    const requestId = await turnRunning(test);
    receiptLost(test);

    test = restartChat(test, { status: WORKING });
    await test.chat.reconcile(Promise.resolve());
    await until(() => runtimeEvents(test).length === 1);

    expect(test.queue.findByRequestId(requestId)?.status).toBe('failed');
    expect(answers(test)).toMatchObject([{ status: 'failed' }]);
    expect(runtimeEvents(test)).toEqual(['turnEnded']);
    expect(dispatches(test)).toHaveLength(1);
  });
});
