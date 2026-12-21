import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { RequestId } from '@taube-bot/shared/contracts';
import {
  createQueueTestSetup,
  enqueued,
  JONAS,
  MIRA,
  newTaubeSessionId,
  removeQueueTestSetup,
  restart,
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

const claim = (agentId = MIRA) => setup.queue.claimNext(agentId, { containerRunning: true });

/** Starts the agent's next turn: claimed and with its Taube run attached. */
const sendNext = (agentId = MIRA) => startTurn(setup.queue, agentId);

describe('FIFO per agent', () => {
  it('§11.1: a page of waiting entries reads only the first ones and counts all', () => {
    ['one', 'two', 'three'].forEach((content) => message(content));
    message('other agent', JONAS);

    const page = setup.queue.waitingPage(MIRA, 2);

    expect(page.entries.map(({ content }) => content)).toEqual(['one', 'two']);
    expect(page.total).toBe(3);
  });

  it('§2: two messages and a routine arriving at the same moment run as three turns in arrival order', () => {
    message('first');
    enqueued(setup.queue, { agentId: MIRA, kind: 'routine', content: 'daily report' });
    message('second');

    const turns = [1, 2, 3].map(() => runNextTurn(setup.queue, MIRA).content);

    expect(turns).toEqual(['first', 'daily report', 'second']);
    expect(claim()).toBeUndefined();
  });

  it('§2.3: claiming sets the entry to sent at once, before its run is known', () => {
    message('first');

    expect(claim()).toMatchObject({ content: 'first', status: 'sent', taubeSessionId: null });
  });

  it('§2.3: a second claim gets nothing while the first entry is sent', () => {
    message('first');
    message('second');
    const first = claim();
    if (first === undefined) throw new Error('no entry due');

    expect(setup.queue.discard(first.requestId).ok).toBe(false);
    expect(claim()).toBeUndefined();
  });

  it.each(['markDone', 'markFailed'] as const)('§2.3: after %s the next entry goes out', (end) => {
    message('first');
    message('second');
    const sent = sendNext();

    valueOf(setup.queue[end](sent.requestId));

    expect(claim()?.content).toBe('second');
  });

  it('§2.3: a dispatch that fails is marked failed and frees the queue', () => {
    message('first');
    message('second');
    const claimed = claim();
    if (claimed === undefined) throw new Error('no entry due');

    valueOf(setup.queue.markFailed(claimed.requestId));

    expect(claim()?.content).toBe('second');
  });

  it('E6: a message that arrives during a turn shows as waiting and goes out after the turn', () => {
    message('first');
    const sent = sendNext();
    message('during the turn');

    expect(setup.queue.listWaiting(MIRA).map(({ content, status }) => [content, status])).toEqual([
      ['during the turn', 'waiting'],
    ]);
    valueOf(setup.queue.markDone(sent.requestId));
    expect(claim()?.content).toBe('during the turn');
  });

  it('§2.3: a turn of one agent does not hold back the queue of another', () => {
    message('for Mira');
    message('for Jonas', JONAS);
    sendNext(MIRA);

    expect(claim(JONAS)?.content).toBe('for Jonas');
  });
});

describe('status transitions', () => {
  it('§2.3: attaching records the Taube session ID of the registered run', () => {
    message('hello');
    const claimed = claim();
    if (claimed === undefined) throw new Error('no entry due');
    const taubeSessionId = newTaubeSessionId();

    const sent = valueOf(setup.queue.attachSession(claimed.requestId, taubeSessionId));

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

describe('restart', () => {
  it('§2.4: a sent entry is found by Taube session ID and request ID after a restart', () => {
    message('first');
    message('second');
    const claimed = claim();
    if (claimed === undefined) throw new Error('no entry due');
    const taubeSessionId = newTaubeSessionId();
    const sent = valueOf(setup.queue.attachSession(claimed.requestId, taubeSessionId));

    restart(setup);

    expect(setup.queue.listSent()).toEqual([sent]);
    expect(setup.queue.findByRequestId(sent.requestId)).toEqual(sent);
    expect(setup.queue.findByTaubeSessionId(taubeSessionId)).toEqual(sent);
    expect(claim()).toBeUndefined();
  });

  it('§2.4: an entry claimed before its run was known is found by its request ID after a restart', () => {
    message('first');
    const claimed = claim();
    if (claimed === undefined) throw new Error('no entry due');

    restart(setup);

    expect(setup.queue.listSent()).toEqual([claimed]);
    expect(setup.queue.findByRequestId(claimed.requestId)?.taubeSessionId).toBeNull();
  });

  it('§2.4: a run that ends during the restart frees the queue in order', () => {
    message('first');
    message('second');
    message('third');
    const sent = sendNext();
    restart(setup);

    valueOf(setup.queue.markDone(sent.requestId));

    expect(
      [runNextTurn(setup.queue, MIRA), runNextTurn(setup.queue, MIRA)].map((e) => e.content),
    ).toEqual(['second', 'third']);
  });
});
