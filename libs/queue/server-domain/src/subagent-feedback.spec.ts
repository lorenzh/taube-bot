import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { STARTS_CONTAINER } from '@taube-bot/queue/contracts';
import {
  createQueueTestSetup,
  enqueued,
  MIRA,
  removeQueueTestSetup,
  runNextTurn,
  startTurn,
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

const claim = (containerRunning = true) => setup.queue.claimNext(MIRA, { containerRunning });

const message = (content: string) =>
  enqueued(setup.queue, { agentId: MIRA, kind: 'message', content });

describe('due time and bundling', () => {
  it('§2.3: a feedback entry falls due 30 s after the end', () => {
    valueOf(subagentEnded('tests done'));

    setup.clock.advance(30 * SECOND_MS - 1);
    expect(claim()).toBeUndefined();
    setup.clock.advance(1);
    expect(claim()).toMatchObject({ kind: 'subagent', content: 'tests done' });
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

  it('§2.3: an end within 30 s joins the entry even when a message waits meanwhile', () => {
    const first = valueOf(subagentEnded('tests done'));
    setup.clock.advance(10 * SECOND_MS);
    message('are you there?');

    expect(valueOf(subagentEnded('docs done')).requestId).toBe(first.requestId);
  });

  it('§2.3: an end within 30 s joins the entry even when a turn runs meanwhile', () => {
    const first = valueOf(subagentEnded('tests done'));
    setup.clock.advance(10 * SECOND_MS);
    message('are you there?');
    startTurn(setup.queue, MIRA);

    expect(valueOf(subagentEnded('docs done')).content).toBe('tests done\n\ndocs done');
    expect(setup.queue.findByRequestId(first.requestId)?.status).toBe('waiting');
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

describe('when no new entry is made', () => {
  it('§2.3: no entry while a turn of the main agent runs', () => {
    message('hi');
    startTurn(setup.queue, MIRA);

    expect(subagentEnded('tests done')).toEqual({ ok: false, code: 'queue.turn-running' });
  });

  it.each(['message', 'routine'] as const)('§2.3: no entry while a %s entry waits', (kind) => {
    enqueued(setup.queue, { agentId: MIRA, kind, content: 'waiting' });

    expect(subagentEnded('tests done')).toEqual({ ok: false, code: 'queue.entry-waiting' });
  });
});

describe('container not running at due time', () => {
  it('§9.5: a sub-agent ends while the container stops after idle time: no start, entry discarded', () => {
    const entry = valueOf(subagentEnded('tests done'));
    setup.clock.advance(30 * SECOND_MS);

    expect(STARTS_CONTAINER[entry.kind]).toBe(false);
    expect(claim(false)).toBeUndefined();
    expect(setup.queue.discardDueFeedback(MIRA)).toEqual([
      { ...entry, status: 'discarded', updatedAt: setup.clock.now().toISOString() },
    ]);
    expect(claim()).toBeUndefined();
  });

  it('§2.3: with the container down, a due feedback entry is skipped and a later message starts it', () => {
    valueOf(subagentEnded('tests done'));
    setup.clock.advance(10 * SECOND_MS);
    // The container died; the user's next message starts it again (spec §2.1).
    message('are you there?');
    setup.clock.advance(20 * SECOND_MS);

    const discarded = setup.queue.discardDueFeedback(MIRA);

    expect(discarded.map(({ kind }) => kind)).toEqual(['subagent']);
    expect(claim(false)?.content).toBe('are you there?');
  });

  it('§2.3: an entry not yet due stays', () => {
    valueOf(subagentEnded('tests done'));
    setup.clock.advance(10 * SECOND_MS);

    expect(setup.queue.discardDueFeedback(MIRA)).toEqual([]);
  });
});

describe('at most 10 per agent and hour', () => {
  type Ending = 'done' | 'discarded' | 'failed';

  /** One feedback entry that falls due and then ends the given way. */
  function feedbackEntry(content: string, ending: Ending): void {
    valueOf(subagentEnded(content));
    setup.clock.advance(30 * SECOND_MS);
    if (ending === 'discarded') {
      setup.queue.discardDueFeedback(MIRA);
    } else if (ending === 'done') {
      runNextTurn(setup.queue, MIRA);
    } else {
      valueOf(setup.queue.markFailed(startTurn(setup.queue, MIRA).requestId));
    }
  }

  /** Ten feedback entries, one every five minutes, the first at the start time. */
  function tenFeedbackEntries(ending: Ending = 'done'): void {
    for (let entry = 1; entry <= 10; entry += 1) {
      feedbackEntry(`sub-agent ${entry} done`, ending);
      setup.clock.advance(5 * MINUTE_MS - 30 * SECOND_MS);
    }
  }

  it('§9.5: eleven sub-agents ending one by one within an hour give at most 10 feedback entries', () => {
    tenFeedbackEntries();

    expect(subagentEnded('sub-agent 11 done')).toEqual({
      ok: false,
      code: 'queue.feedback-limit',
    });
    expect(setup.queue.listWaiting(MIRA)).toEqual([]);
  });

  it.each(['discarded', 'failed'] as const)('§2.3: %s feedback entries count too', (ending) => {
    tenFeedbackEntries(ending);

    expect(subagentEnded('sub-agent 11 done')).toEqual({
      ok: false,
      code: 'queue.feedback-limit',
    });
  });

  it('§2.3: the limit holds until one hour after the first entry', () => {
    tenFeedbackEntries();
    setup.clock.advance(10 * MINUTE_MS - 1);

    expect(subagentEnded('sub-agent 11 done').ok).toBe(false);
    setup.clock.advance(1);
    expect(subagentEnded('sub-agent 11 done').ok).toBe(true);
  });
});
