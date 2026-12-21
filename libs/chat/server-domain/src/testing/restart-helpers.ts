import { createChatSessionRepository } from '@taube-bot/chat/server-data';
import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import type { RequestId } from '@taube-bot/shared/contracts';
import { REQUEST_LOOKUP } from '../chat.constants';
import { AGENT, until, type ChatTest } from './chat-test-setup';

/** Shared steps of the restart reconcile's tests (spec §2.4). */

export const WORKING: ContainerStatus = {
  state: 'working',
  startId: 1,
  subagents: [],
  vaultRuns: 0,
};

export const messages = (t: ChatTest) => t.chat.page(AGENT, { limit: 50 }).messages;
export const answers = (t: ChatTest) => messages(t).filter((message) => message.role === 'agent');
export const opsOf = (t: ChatTest, op: string) => t.fake.calls.filter((call) => call.op === op);
export const dispatches = (t: ChatTest) =>
  t.fake.calls.filter(({ op }) => op === 'dispatchNew' || op === 'dispatchFollowUp');
export const runtimeEvents = (t: ChatTest) => t.runtime.events.map(({ event }) => event.type);

export function send(t: ChatTest, content: string) {
  const sent = t.chat.send(AGENT, { content, mode: 'continue' });
  if (!sent.ok) throw new Error(sent.code);
  return sent.value.requestId;
}

/** A turn whose run `run-1` runs in Taube and has said `Hel` so far. */
export async function turnRunning(t: ChatTest) {
  const requestId = send(t, 'Hello');
  await until(() => t.fake.run('run-1')?.watchers.length === 1);
  t.fake.say('run-1', 'Hel');
  return requestId;
}

/** The server stopped after the claim, before the dispatch was recorded or sent. */
export function claimedOnly(t: ChatTest): RequestId {
  const queued = t.queue.enqueue({ agentId: AGENT, kind: 'message', content: 'Hello' });
  if (!queued.ok) throw new Error(queued.code);
  t.queue.claimNext(AGENT, { containerRunning: true });
  return queued.value.requestId;
}

/** The run of the entry as recorded before its dispatch, without a receipt. */
export function recordedRun(t: ChatTest, requestId: RequestId) {
  const sessions = createChatSessionRepository(t.db);
  const startedAt = t.clock.now().toISOString();
  const session = sessions.insertSession({ agentId: AGENT, backend: 'codex', startedAt });
  sessions.insertRun({
    ...{ chatSessionId: session.id, agentId: AGENT, queueRequestId: requestId },
    ...{ taubeRequestId: requestId, taubeSessionId: null, startId: 1, ended: false },
    createdAt: startedAt,
  });
}

/** Lets the request lookup list `times` times in all, one delay apart. */
export async function listTimes(t: ChatTest, times: number) {
  for (let listed = 1; listed <= times; listed += 1) {
    await until(() => opsOf(t, 'listSessions').length === listed);
    if (listed < times) t.clock.advance(REQUEST_LOOKUP.delayMs);
  }
}
