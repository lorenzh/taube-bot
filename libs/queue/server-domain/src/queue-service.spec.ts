import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { RequestId } from '@taube-bot/shared/contracts';
import {
  createQueueTestSetup,
  JONAS,
  MIRA,
  newTaubeSessionId,
  removeQueueTestSetup,
  restart,
  runNextTurn,
  valueOf,
  type QueueTestSetup,
} from './queue-test-setup';

let setup: QueueTestSetup;

beforeEach(() => {
  setup = createQueueTestSetup();
});

afterEach(() => removeQueueTestSetup(setup));

const message = (content: string, agentId = MIRA) =>
  setup.queue.enqueue({ agentId, kind: 'message', content });

/** Takes the agent's next entry and marks it sent, as the start of a turn does. */
function sendNext(agentId = MIRA) {
  const entry = setup.queue.next(agentId);
  if (entry === undefined) throw new Error('no entry due');
  return valueOf(setup.queue.markSent(entry.requestId, newTaubeSessionId()));
}

describe('FIFO per agent', () => {
  it('§2: two messages and a routine arriving at the same moment run as three turns in arrival order', () => {
    message('first');
    setup.queue.enqueue({ agentId: MIRA, kind: 'routine', content: 'daily report' });
    message('second');

    const turns = [1, 2, 3].map(() => runNextTurn(setup.queue, MIRA)?.content);

    expect(turns).toEqual(['first', 'daily report', 'second']);
    expect(setup.queue.next(MIRA)).toBeUndefined();
  });

  it('§2.3: hands out no second entry while one is sent', () => {
    message('first');
    message('second');

    sendNext();

    expect(setup.queue.next(MIRA)).toBeUndefined();
  });

  it.each(['markDone', 'markFailed'] as const)('§2.3: after %s the next entry goes out', (end) => {
    message('first');
    message('second');
    const sent = sendNext();

    valueOf(setup.queue[end](sent.requestId));

    expect(setup.queue.next(MIRA)?.content).toBe('second');
  });

  it('E6: a message that arrives during a turn shows as waiting and goes out after the turn', () => {
    message('first');
    const sent = sendNext();
    message('during the turn');

    expect(setup.queue.listWaiting(MIRA).map(({ content, status }) => [content, status])).toEqual([
      ['during the turn', 'waiting'],
    ]);
    valueOf(setup.queue.markDone(sent.requestId));
    expect(setup.queue.next(MIRA)?.content).toBe('during the turn');
  });

  it('§2.3: a turn of one agent does not hold back the queue of another', () => {
    message('for Mira');
    message('for Jonas', JONAS);
    sendNext(MIRA);

    expect(setup.queue.next(JONAS)?.content).toBe('for Jonas');
  });
});

describe('status transitions', () => {
  it('§2.3: sent records the Taube session ID of the registered run', () => {
    const { requestId } = message('hello');
    const taubeSessionId = newTaubeSessionId();

    const sent = valueOf(setup.queue.markSent(requestId, taubeSessionId));

    expect(sent).toMatchObject({ status: 'sent', taubeSessionId });
  });

  it.each([
    ['markDone', 'done'],
    ['markFailed', 'failed'],
  ] as const)('§2.3: %s ends a sent entry as %s', (end, status) => {
    message('hello');
    const { requestId } = sendNext();
    setup.clock.advance(60_000);

    const ended = valueOf(setup.queue[end](requestId));

    expect(ended).toMatchObject({ status, updatedAt: '2026-12-21T09:31:00.000Z' });
  });

  it('§2.3: the user cannot discard a message that went out meanwhile', () => {
    message('hello');
    const { requestId } = sendNext();

    expect(setup.queue.discard(requestId)).toEqual({
      ok: false,
      code: 'queue.invalid-transition',
    });
  });

  it('§2.3: an entry the user discarded while its turn started is not sent', () => {
    const { requestId } = message('hello');
    valueOf(setup.queue.discard(requestId));

    expect(setup.queue.markSent(requestId, newTaubeSessionId())).toEqual({
      ok: false,
      code: 'queue.invalid-transition',
    });
  });

  it.each(['markDone', 'markFailed'] as const)(
    '§2.4: a second end of a finished turn after a restart is rejected (%s)',
    (end) => {
      message('hello');
      const { requestId } = sendNext();
      valueOf(setup.queue.markDone(requestId));

      expect(setup.queue[end](requestId)).toEqual({
        ok: false,
        code: 'queue.invalid-transition',
      });
      expect(setup.queue.findByRequestId(requestId)?.status).toBe('done');
    },
  );

  it('§2.3: discarding an unknown entry reports not-found', () => {
    expect(setup.queue.discard(RequestId.parse('unknown'))).toEqual({
      ok: false,
      code: 'queue.not-found',
    });
  });
});

describe('discard', () => {
  it('§2.3: the user discards a waiting message, and it is never sent', () => {
    message('first');
    const discarded = message('second');
    const sent = sendNext();

    expect(valueOf(setup.queue.discard(discarded.requestId)).status).toBe('discarded');
    valueOf(setup.queue.markDone(sent.requestId));
    expect(setup.queue.next(MIRA)).toBeUndefined();
  });

  it('§2.3: discarding all waiting entries of an agent keeps the sent one and other agents', () => {
    message('first');
    message('second');
    setup.queue.enqueue({ agentId: MIRA, kind: 'routine', content: 'daily report' });
    message('for Jonas', JONAS);
    const sent = sendNext();

    const discarded = setup.queue.discardWaiting(MIRA);

    expect(discarded.map(({ content, status }) => [content, status])).toEqual([
      ['second', 'discarded'],
      ['daily report', 'discarded'],
    ]);
    expect(setup.queue.findByRequestId(sent.requestId)?.status).toBe('sent');
    expect(setup.queue.listWaiting(JONAS).map(({ content }) => content)).toEqual(['for Jonas']);
  });

  it('§9.1: deleting an agent discards its waiting entries', async () => {
    message('first');
    message('for Jonas', JONAS);

    await setup.queue.onAgentDeleted(MIRA);

    expect(setup.queue.listWaiting(MIRA)).toEqual([]);
    expect(setup.queue.listWaiting(JONAS)).toHaveLength(1);
  });
});

describe('restart', () => {
  it('§2.4: a sent entry is found by Taube session ID and request ID after a restart', () => {
    const { requestId } = message('first');
    message('second');
    const taubeSessionId = newTaubeSessionId();
    const sent = valueOf(setup.queue.markSent(requestId, taubeSessionId));

    restart(setup);

    expect(setup.queue.listSent()).toEqual([sent]);
    expect(setup.queue.findByRequestId(requestId)).toEqual(sent);
    expect(setup.queue.findByTaubeSessionId(taubeSessionId)).toEqual(sent);
    expect(setup.queue.next(MIRA)).toBeUndefined();
  });

  it('§2.4: a run that ends during the restart frees the queue in order', () => {
    message('first');
    message('second');
    message('third');
    const sent = sendNext();
    restart(setup);

    valueOf(setup.queue.markDone(sent.requestId));

    expect(
      [runNextTurn(setup.queue, MIRA), runNextTurn(setup.queue, MIRA)].map((e) => e?.content),
    ).toEqual(['second', 'third']);
  });
});
