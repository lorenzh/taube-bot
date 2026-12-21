import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { STARTS_CONTAINER } from '@taube-bot/queue/contracts';
import {
  createQueueTestSetup,
  MIRA,
  newTaubeSessionId,
  removeQueueTestSetup,
  runNextTurn,
  valueOf,
  type QueueTestSetup,
} from './queue-test-setup';

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const CHAT = 'chat';
const ROUTINE_SESSION = 'routine-run-7';

let setup: QueueTestSetup;

beforeEach(() => {
  setup = createQueueTestSetup();
});

afterEach(() => removeQueueTestSetup(setup));

/** A sub-agent of the chat or a routine session ended while the container runs. */
const subagentEnded = (content: string, feedbackSession = CHAT) =>
  setup.queue.enqueueFeedback({ agentId: MIRA, feedbackSession, content });

/** A sub-agent ends, its feedback entry falls due after 30 s and runs as a turn. */
function feedbackTurn(content: string): void {
  valueOf(subagentEnded(content));
  setup.clock.advance(30 * SECOND_MS);
  runNextTurn(setup.queue, MIRA);
}

describe('due time and bundling', () => {
  it('§2.3: a feedback entry falls due 30 s after the end', () => {
    valueOf(subagentEnded('tests done'));

    setup.clock.advance(30 * SECOND_MS - 1);
    expect(setup.queue.next(MIRA)).toBeUndefined();
    setup.clock.advance(1);
    expect(setup.queue.next(MIRA)).toMatchObject({ kind: 'subagent', content: 'tests done' });
  });

  it('§2.3: further ends of the same session within 30 s join the entry', () => {
    const first = valueOf(subagentEnded('tests done'));
    setup.clock.advance(20 * SECOND_MS);

    const joined = valueOf(subagentEnded('docs done'));

    expect(joined.requestId).toBe(first.requestId);
    expect(joined.content).toBe('tests done\n\ndocs done');
    expect(joined.dueAt).toBe(first.dueAt);
    expect(setup.queue.listWaiting(MIRA)).toHaveLength(1);
  });

  it('§2.3: one entry per session: an end in a routine session gets its own entry', () => {
    const chat = valueOf(subagentEnded('tests done'));

    const routine = valueOf(subagentEnded('report done', ROUTINE_SESSION));

    expect(routine.requestId).not.toBe(chat.requestId);
    expect(setup.queue.listWaiting(MIRA).map(({ feedbackSession }) => feedbackSession)).toEqual([
      CHAT,
      ROUTINE_SESSION,
    ]);
  });

  it('§2.3: an end after the entry fell due starts a new entry', () => {
    const first = valueOf(subagentEnded('tests done'));
    setup.clock.advance(30 * SECOND_MS);

    const second = valueOf(subagentEnded('docs done'));

    expect(second.requestId).not.toBe(first.requestId);
  });
});

describe('when no entry is made', () => {
  it('§2.3: no entry while a turn of the main agent runs', () => {
    const { requestId } = setup.queue.enqueue({ agentId: MIRA, kind: 'message', content: 'hi' });
    valueOf(setup.queue.markSent(requestId, newTaubeSessionId()));

    expect(subagentEnded('tests done')).toEqual({ ok: false, code: 'queue.turn-running' });
  });

  it.each(['message', 'routine'] as const)('§2.3: no entry while a %s entry waits', (kind) => {
    setup.queue.enqueue({ agentId: MIRA, kind, content: 'waiting' });

    expect(subagentEnded('tests done')).toEqual({ ok: false, code: 'queue.entry-waiting' });
  });
});

describe('container not running at due time', () => {
  it('§9.5: a sub-agent ends while the container stops after idle time: no start, entry discarded', () => {
    const entry = valueOf(subagentEnded('tests done'));
    setup.clock.advance(30 * SECOND_MS);

    const discarded = setup.queue.discardDueFeedback(MIRA);

    expect(STARTS_CONTAINER[entry.kind]).toBe(false);
    expect(discarded).toEqual([
      { ...entry, status: 'discarded', updatedAt: setup.clock.now().toISOString() },
    ]);
    expect(setup.queue.next(MIRA)).toBeUndefined();
  });

  it('§2.3: a due feedback entry is discarded while a later message waits for the start', () => {
    valueOf(subagentEnded('tests done'));
    setup.clock.advance(10 * SECOND_MS);
    // The container died; the user's next message starts it again (spec §2.1).
    setup.queue.enqueue({ agentId: MIRA, kind: 'message', content: 'are you there?' });
    setup.clock.advance(20 * SECOND_MS);

    setup.queue.discardDueFeedback(MIRA);

    expect(setup.queue.listWaiting(MIRA).map(({ kind }) => kind)).toEqual(['message']);
  });

  it('§2.3: an entry not yet due stays', () => {
    valueOf(subagentEnded('tests done'));
    setup.clock.advance(10 * SECOND_MS);

    expect(setup.queue.discardDueFeedback(MIRA)).toEqual([]);
  });
});

describe('at most 10 per agent and hour', () => {
  /** Ten feedback turns, one every five minutes, the first at the start time. */
  function tenFeedbackTurns(): void {
    for (let turn = 1; turn <= 10; turn += 1) {
      feedbackTurn(`sub-agent ${turn} done`);
      setup.clock.advance(5 * MINUTE_MS - 30 * SECOND_MS);
    }
  }

  it('§9.5: eleven sub-agents ending one by one within an hour give at most 10 feedback entries', () => {
    tenFeedbackTurns();

    expect(subagentEnded('sub-agent 11 done')).toEqual({
      ok: false,
      code: 'queue.feedback-limit',
    });
    expect(setup.queue.listWaiting(MIRA)).toEqual([]);
  });

  it('§2.3: the limit holds until one hour after the first entry', () => {
    tenFeedbackTurns();
    setup.clock.advance(10 * MINUTE_MS - 1);

    expect(subagentEnded('sub-agent 11 done').ok).toBe(false);
    setup.clock.advance(1);
    expect(subagentEnded('sub-agent 11 done').ok).toBe(true);
  });
});
