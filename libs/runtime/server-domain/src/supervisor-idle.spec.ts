import { describe, expect, it } from 'bun:test';
import {
  answerOneMessage,
  LENA,
  MINUTE,
  MIRA,
  OTTO,
  setup,
  START,
  startIdOf,
  startWorking,
  stored,
  SUB_A,
} from './supervisor-test-setup';

describe('idle timer', () => {
  it.each([
    { label: 'the default of 20 min', options: {}, minutes: 20 },
    { label: 'an agent override of 120 min', options: { agentIdleMinutes: 120 }, minutes: 120 },
    { label: 'an agent override of 5 min', options: { agentIdleMinutes: 5 }, minutes: 5 },
    { label: 'a global setting of 5 min', options: { globalIdleMinutes: 5 }, minutes: 5 },
  ])('§2: with $label, runs 1 min before and stops at the idle time', ({ options, minutes }) => {
    const context = setup(options);
    answerOneMessage(context, MIRA);

    context.clock.advance((minutes - 1) * MINUTE);
    expect(context.supervisor.status(MIRA).state).toBe('ready');

    context.clock.advance(MINUTE);
    expect(context.supervisor.status(MIRA).state).toBe('stopped');
    expect(context.count(MIRA, 'stopContainer')).toBe(1);
  });

  it('§2: does not stop during a turn of 90 min, then stops 20 min after it ends', () => {
    const context = setup();
    startWorking(context, MIRA);

    context.clock.advance(90 * MINUTE);
    expect(context.supervisor.status(MIRA).state).toBe('working');

    context.supervisor.dispatch(MIRA, { type: 'turnEnded', nextEntry: null });
    context.clock.advance(19 * MINUTE);
    expect(context.supervisor.status(MIRA).state).toBe('ready');
    context.clock.advance(MINUTE);
    expect(context.supervisor.status(MIRA).state).toBe('stopped');
  });

  it('§2: runs 30 min after the last message while a sub-agent works; stops 20 min after it ends', () => {
    const context = setup();
    startWorking(context, MIRA);
    context.supervisor.dispatch(MIRA, { type: 'subagentStarted', subagent: SUB_A });
    context.supervisor.dispatch(MIRA, { type: 'turnEnded', nextEntry: null });

    context.clock.advance(30 * MINUTE);
    expect(context.supervisor.status(MIRA).state).toBe('ready');

    context.supervisor.dispatch(MIRA, { type: 'subagentEnded', subagent: SUB_A });
    context.clock.advance(19 * MINUTE);
    expect(context.supervisor.status(MIRA).state).toBe('ready');
    context.clock.advance(MINUTE);
    expect(context.supervisor.status(MIRA).state).toBe('stopped');
  });

  it('§2.1: a new message restarts the idle time', () => {
    const context = setup();
    answerOneMessage(context, MIRA);

    context.clock.advance(15 * MINUTE);
    context.supervisor.dispatch(MIRA, { type: 'entryQueued', kind: 'message' });
    context.supervisor.dispatch(MIRA, { type: 'turnEnded', nextEntry: null });
    context.clock.advance(19 * MINUTE);

    expect(context.supervisor.status(MIRA).state).toBe('ready');
    expect(context.supervisor.lastActivityAt(MIRA)).toEqual(
      new Date(START.getTime() + 15 * MINUTE),
    );
  });

  it('§2.3: a message during the idle stop starts the container right after the stop', () => {
    const context = setup();
    answerOneMessage(context, MIRA);
    context.clock.advance(20 * MINUTE);

    context.supervisor.dispatch(MIRA, { type: 'entryQueued', kind: 'message' });

    expect(context.effects(MIRA).slice(-4)).toEqual([
      'stopContainer',
      'requestSlot',
      'resetIdle',
      'startContainer',
    ]);
  });
});

describe('settings changes', () => {
  it('§2.1: a lowered agent override stops an agent idle that long at once', () => {
    const context = setup({ agentIdleMinutes: 120 });
    answerOneMessage(context, MIRA);
    context.clock.advance(30 * MINUTE);

    context.idle.agent = 20;
    context.supervisor.reevaluate();

    expect(context.supervisor.status(MIRA).state).toBe('stopped');
  });

  it('§2.1: a lowered global idle time applies from the last activity, not the old timer', () => {
    const context = setup({ globalIdleMinutes: 60 });
    answerOneMessage(context, MIRA);
    context.clock.advance(10 * MINUTE);

    context.idle.global = 20;
    context.supervisor.reevaluate();
    context.clock.advance(9 * MINUTE);
    expect(context.supervisor.status(MIRA).state).toBe('ready');

    context.clock.advance(MINUTE);
    expect(context.supervisor.status(MIRA).state).toBe('stopped');
  });

  it('§2.1: a raised idle time keeps the container running past the old one', () => {
    const context = setup({ agentIdleMinutes: 20 });
    answerOneMessage(context, MIRA);
    context.clock.advance(10 * MINUTE);

    context.idle.agent = 60;
    context.supervisor.reevaluate();
    context.clock.advance(49 * MINUTE);
    expect(context.supervisor.status(MIRA).state).toBe('ready');

    context.clock.advance(MINUTE);
    expect(context.supervisor.status(MIRA).state).toBe('stopped');
  });
});

describe('restart and removal', () => {
  it('§2.4: a restored ready agent stops 20 min after its stored last activity', () => {
    const context = setup();
    const status = { state: 'ready', startId: 3, subagents: [], vaultRuns: 0 } as const;

    context.supervisor.restore(MIRA, stored(status, new Date(START.getTime() - 15 * MINUTE)));
    context.supervisor.reevaluate();
    context.clock.advance(5 * MINUTE - 1);
    expect(context.supervisor.status(MIRA).state).toBe('ready');

    context.clock.advance(1);
    expect(context.supervisor.status(MIRA).state).toBe('stopped');
  });

  it('§2.4: restore only records; slots and idle stops follow in reevaluate', () => {
    const context = setup({ maxRunning: 1 });
    const waiting = {
      state: 'starting',
      phase: 'waiting-for-slot',
      attempt: 0,
      startId: null,
    } as const;
    const ready = { state: 'ready', startId: 2, subagents: [], vaultRuns: 0 } as const;
    const working = { state: 'working', startId: 4, subagents: [], vaultRuns: 0 } as const;

    context.supervisor.restore(OTTO, stored(waiting, START));
    context.supervisor.restore(MIRA, stored(ready, new Date(START.getTime() - 30 * MINUTE)));
    context.supervisor.restore(LENA, stored(working, START));
    expect(context.changes).toEqual([]);

    context.supervisor.reevaluate();
    expect(context.supervisor.status(MIRA).state).toBe('stopped');
    expect(context.supervisor.status(OTTO)).toMatchObject({ phase: 'waiting-for-slot' });
    expect(context.supervisor.status(LENA)).toEqual(working);

    context.supervisor.dispatch(LENA, { type: 'turnEnded', nextEntry: null });
    expect(context.supervisor.status(OTTO)).toMatchObject({ phase: 'creating' });
    expect(startIdOf(context.supervisor, OTTO)).toBeGreaterThan(4);
  });

  it('§2.4: a restored running agent without a last activity counts as active from now', () => {
    const context = setup();
    const status = { state: 'ready', startId: 3, subagents: [], vaultRuns: 0 } as const;

    context.supervisor.restore(MIRA, stored(status, null));
    context.supervisor.reevaluate();
    context.clock.advance(20 * MINUTE - 1);
    expect(context.supervisor.status(MIRA).state).toBe('ready');

    context.clock.advance(1);
    expect(context.supervisor.status(MIRA).state).toBe('stopped');
  });

  it('§2.4: a restart after restore gets a start ID of its own', () => {
    const context = setup();
    context.supervisor.restore(MIRA, stored({ state: 'stopped' }, null));
    context.supervisor.restore(
      OTTO,
      stored({ state: 'error', cause: 'memory', during: 'run', nextAttempt: null }, null),
    );
    context.supervisor.restore(
      LENA,
      stored({ state: 'ready', startId: 9, subagents: [], vaultRuns: 0 }, START),
    );

    context.supervisor.dispatch(MIRA, { type: 'entryQueued', kind: 'message' });

    expect(startIdOf(context.supervisor, MIRA)).toBeGreaterThan(9);
  });

  it('§2.4: the stored start ID of a stopped container is never handed out again', () => {
    const context = setup();
    context.supervisor.restore(MIRA, { ...stored({ state: 'stopped' }, null), lastStartId: 12 });

    context.supervisor.dispatch(MIRA, { type: 'entryQueued', kind: 'message' });

    expect(startIdOf(context.supervisor, MIRA)).toBe(13);
  });

  it('§9.1: a deleted agent that waited for a slot neither gets one nor evicts another', () => {
    const context = setup({ maxRunning: 1 });
    startWorking(context, MIRA);
    context.supervisor.dispatch(OTTO, { type: 'entryQueued', kind: 'message' });

    context.supervisor.forget(OTTO);
    context.supervisor.dispatch(MIRA, { type: 'turnEnded', nextEntry: null });

    expect(context.supervisor.status(MIRA).state).toBe('ready');
    expect(context.effects(OTTO)).not.toContain('startContainer');
  });

  it('§9.1: a deleted agent reports nothing when its old idle timer would fire', () => {
    const context = setup();
    answerOneMessage(context, MIRA);
    const before = context.changes.length;

    context.supervisor.forget(MIRA);
    context.clock.advance(60 * MINUTE);

    expect(context.changes.length).toBe(before);
    expect(context.supervisor.status(MIRA).state).toBe('stopped');
  });
});
