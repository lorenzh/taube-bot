import { afterEach, describe, expect, it } from 'bun:test';
import { createChatSessionRepository } from '@taube-bot/chat/server-data';
import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import { TURN_TIME_LIMIT_MS } from './chat.constants';
import { AGENT, restartChat, setupChat, until, type ChatTest } from './testing/chat-test-setup';
import {
  answers,
  claimedOnly,
  dispatches,
  messages,
  opsOf,
  runtimeEvents,
  send,
  turnRunning,
  WORKING,
} from './testing/restart-helpers';

let test: ChatTest;

afterEach(() => test.close());

const STOPPED: ContainerStatus = { state: 'stopped' };
const MINUTE = 60_000;

/** The server restarts; the container reconcile has already set the agent's state. */
async function restart(status: ContainerStatus = WORKING) {
  test = restartChat(test, { status });
  await test.chat.reconcile(Promise.resolve());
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
