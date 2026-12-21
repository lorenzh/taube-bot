import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { SUBAGENT_FEEDBACK } from '@taube-bot/queue/contracts';
import {
  createQueueTestSetup,
  enqueued,
  JONAS,
  MIRA,
  removeQueueTestSetup,
  runNextTurn,
  startTurn,
  valueOf,
  type QueueTestSetup,
} from './queue-test-setup';

let setup: QueueTestSetup;

beforeEach(() => {
  setup = createQueueTestSetup();
});

afterEach(() => removeQueueTestSetup(setup));

const message = (content: string, agentId = MIRA) =>
  enqueued(setup.queue, { agentId, kind: 'message', content });

/** Ten sub-agents of Mira end one after another, each with its own feedback turn. */
function tenFeedbackTurns(): void {
  for (let turn = 1; turn <= SUBAGENT_FEEDBACK.maxPerWindow; turn += 1) {
    valueOf(
      setup.queue.enqueueFeedback({ agentId: MIRA, feedbackSession: 'chat', content: `${turn}` }),
    );
    setup.clock.advance(SUBAGENT_FEEDBACK.delayMs);
    runNextTurn(setup.queue, MIRA);
  }
}

describe('discard', () => {
  it('§2.3: the user discards a waiting message, and it is never sent', () => {
    message('first');
    const discarded = message('second');
    const sent = startTurn(setup.queue, MIRA);

    expect(valueOf(setup.queue.discard(discarded.requestId)).status).toBe('discarded');
    valueOf(setup.queue.markDone(sent.requestId));
    expect(setup.queue.claimNext(MIRA, { containerRunning: true })).toBeUndefined();
  });

  it('§2.3: discarding all waiting entries of an agent keeps the sent one and other agents', () => {
    message('first');
    message('second');
    enqueued(setup.queue, { agentId: MIRA, kind: 'routine', content: 'daily report' });
    message('for Jonas', JONAS);
    const sent = startTurn(setup.queue, MIRA);

    const discarded = setup.queue.discardWaiting(MIRA);

    expect(discarded.map(({ content, status }) => [content, status])).toEqual([
      ['second', 'discarded'],
      ['daily report', 'discarded'],
    ]);
    expect(setup.queue.listSent()).toEqual([sent]);
    expect(setup.queue.listWaiting(JONAS).map(({ content }) => content)).toEqual(['for Jonas']);
  });
});

describe('deleting an agent', () => {
  it('§9.1: removes every entry of the agent and keeps those of other agents', () => {
    const done = message('first');
    runNextTurn(setup.queue, MIRA);
    message('second');
    const sent = startTurn(setup.queue, MIRA);
    const waiting = message('third');
    const ofJonas = message('for Jonas', JONAS);

    setup.queue.onAgentDeleted(MIRA);

    const left = [done, sent, waiting].map(({ requestId }) =>
      setup.queue.findByRequestId(requestId),
    );
    expect(left).toEqual([undefined, undefined, undefined]);
    expect(setup.queue.listSent()).toEqual([]);
    expect(setup.queue.findByRequestId(ofJonas.requestId)).toEqual(ofJonas);
  });

  it('§9.1: a new agent with the same ID starts with an empty queue and no feedback count', () => {
    tenFeedbackTurns();
    message('first');
    startTurn(setup.queue, MIRA);
    message('second');

    setup.queue.onAgentDeleted(MIRA);

    expect(
      setup.queue.enqueueFeedback({ agentId: MIRA, feedbackSession: 'chat', content: 'new' }).ok,
    ).toBe(true);
    setup.clock.advance(SUBAGENT_FEEDBACK.delayMs);
    expect(setup.queue.claimNext(MIRA, { containerRunning: true })?.content).toBe('new');
  });
});
