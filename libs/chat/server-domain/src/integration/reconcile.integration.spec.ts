import { afterAll, afterEach, beforeAll, describe, expect, it } from 'bun:test';
import { createChatSessionRepository } from '@taube-bot/chat/server-data';
import { startLocalTaube, type LocalTaube } from '@taube-bot/platform/taube-testing';
import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import { AGENT } from '../testing/chat-test-setup';
import {
  eventually,
  restartRealChat,
  setupRealChat,
  type RealChat,
} from '../testing/real-chat-setup';
import {
  RUNNING_PROMPT,
  SLOW_ANSWER,
  SLOW_SCENARIOS,
  answers,
  dispatched,
  messages,
  send,
} from './real-helpers';

// Spec §2.4 step 3 and §13: the restart reconcile against the real Taube CLI.

const WORKING: ContainerStatus = { state: 'working', startId: 1, subagents: [], vaultRuns: 0 };
/** The container was started anew after a hard stop. */
const RESTARTED: ContainerStatus = { state: 'ready', startId: 2, subagents: [], vaultRuns: 0 };

let local: LocalTaube;
let test: RealChat;

beforeAll(async () => {
  local = await startLocalTaube({ scenarios: SLOW_SCENARIOS });
  local.route('slow');
});
afterAll(() => local.close());
afterEach(() => test?.close());

/** A turn whose run is registered in Taube and still runs. */
async function turnRunning() {
  test = setupRealChat(local);
  const requestId = send(test, RUNNING_PROMPT);
  await eventually(() => dispatched(test, requestId));
  return requestId;
}

async function restart(status: ContainerStatus = WORKING) {
  test = restartRealChat(test, { status });
  await test.chat.reconcile(Promise.resolve());
}

const runsOf = async (requestId: string) => {
  const listed = await local.client.listSessions({ agentId: AGENT });
  return listed.ok ? listed.value.filter((run) => run.requestId === requestId) : [];
};

describe('restart reconcile with the real Taube', () => {
  it('§2.4: the complete answer of a run that goes on appears exactly once', async () => {
    const requestId = await turnRunning();

    await restart();
    await eventually(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ text: SLOW_ANSWER, status: 'complete' }]);
    expect(messages(test).filter(({ role }) => role === 'user')).toHaveLength(1);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('done');
    expect(await runsOf(requestId)).toHaveLength(1);
  });

  it('§2.4: a run that ended while the server was down is stored with its result once', async () => {
    const requestId = await turnRunning();
    test.sever();
    const statuses = async () => (await runsOf(requestId)).map(({ status }) => status);
    await eventually(async () => (await statuses()).join() === 'completed', {
      intervalMs: 250,
    });
    expect(await statuses()).toEqual(['completed']);

    await restart();
    await eventually(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ text: SLOW_ANSWER, status: 'complete' }]);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('done');
  });

  it('§2.4: a run whose receipt never arrived is found by its request ID', async () => {
    const requestId = await turnRunning();
    // The server stopped after Taube registered the run, before it stored the receipt.
    test.db.$client.run('UPDATE chat_runs SET taube_session_id = NULL');
    test.db.$client.run('UPDATE queue SET taube_session_id = NULL');

    await restart();
    await eventually(() => answers(test).length === 1);

    const [run] = await runsOf(requestId);
    expect(answers(test)).toMatchObject([{ text: SLOW_ANSWER, taubeSessionId: run?.id }]);
    expect(test.queue.findByRequestId(requestId)).toMatchObject({ taubeSessionId: run?.id });
    expect(createChatSessionRepository(test.db).runsOfEntry(requestId)).toMatchObject([
      { taubeSessionId: run?.id, ended: true },
    ]);
  });

  it('§2.4: a hard container stop during a turn shows "abgebrochen" and leaves no running run', async () => {
    const requestId = await turnRunning();
    // The host went down: the server and the container with it.
    test.sever();
    await local.killContainer(AGENT);

    await restart(RESTARTED);
    await eventually(() => answers(test).length === 1);

    expect(answers(test)).toMatchObject([{ status: 'aborted' }]);
    expect(test.queue.findByRequestId(requestId)?.status).toBe('done');
    expect(await runsOf(requestId)).toMatchObject([
      { status: 'interrupted', failure: { code: 'owner_lost' } },
    ]);
    const running = await local.client.listSessions({ agentId: AGENT, status: 'running' });
    expect(running.ok && running.value).toEqual([]);
  });
});
