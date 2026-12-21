import type { Scenario } from '@taube-bot/platform/taube-testing';
import { AGENT } from '../testing/chat-test-setup';
import type { RealChat } from '../testing/real-chat-setup';

/** The prompt the `slow` scenario answers, after a pause long enough to act on the run. */
export const RUNNING_PROMPT = 'Hello';
export const SLOW_ANSWER = 'Hello there.';
/** The `slow` scenario's pause: long enough to restart the server or stop the run. */
export const SLOW_DELAY_MS = 4000;

/** Scenarios of the test adapter: `slow` answers after a pause, `stuck` only when stopped. */
export const SLOW_SCENARIOS: Readonly<Record<string, Scenario>> = {
  slow: {
    steps: [{ prompt: RUNNING_PROMPT, chunks: ['Hello', ' there.'], delayMs: SLOW_DELAY_MS }],
  },
  stuck: { steps: [{ prompt: RUNNING_PROMPT, text: 'Too late.', delayMs: 10_000 }] },
};

export const messages = (t: RealChat) => t.chat.page(AGENT, { limit: 50 }).messages;
export const answers = (t: RealChat) => messages(t).filter(({ role }) => role === 'agent');
export const notices = (t: RealChat) =>
  messages(t)
    .filter(({ role }) => role === 'notice')
    .map(({ errorCode }) => errorCode);

export function send(t: RealChat, content: string) {
  const sent = t.chat.send(AGENT, { content, mode: 'continue' });
  if (!sent.ok) throw new Error(sent.code);
  return sent.value.requestId;
}

/** Whether Taube's receipt of the entry's run has been stored. */
export const dispatched = (t: RealChat, requestId: string) =>
  (t.queue.findByRequestId(requestId as never)?.taubeSessionId ?? null) !== null;
