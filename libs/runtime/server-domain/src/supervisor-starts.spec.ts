import { describe, expect, it } from 'bun:test';
import {
  answerOneMessage,
  LENA,
  MINUTE,
  MIRA,
  OTTO,
  setup,
  startIdOf,
  startWorking,
  SUB_A,
} from './supervisor-test-setup';

describe('slot settings', () => {
  it('§8.4: a raised maxRunning lets a waiting start go on at once', () => {
    const context = setup({ maxRunning: 1 });
    startWorking(context, MIRA);
    context.supervisor.dispatch(OTTO, { type: 'entryQueued', kind: 'message' });

    context.limits.maxRunning = 2;
    context.supervisor.reevaluate();

    expect(context.supervisor.status(OTTO)).toMatchObject({ phase: 'creating' });
    expect(context.supervisor.status(MIRA).state).toBe('working');
  });
});

describe('start retries', () => {
  it('§2: a failing setup retries after 30 s and 2 min, then pushes once and stays in error', () => {
    const context = setup();
    const failSetup = () =>
      context.supervisor.dispatch(MIRA, {
        type: 'startFailed',
        startId: startIdOf(context.supervisor, MIRA),
        cause: 'setup-agent',
      });
    context.supervisor.dispatch(MIRA, { type: 'entryQueued', kind: 'message' });

    failSetup();
    context.clock.advance(30_000 - 1);
    expect(context.count(MIRA, 'startContainer')).toBe(1);
    context.clock.advance(1);
    expect(context.supervisor.status(MIRA)).toMatchObject({ state: 'starting', attempt: 1 });

    failSetup();
    context.clock.advance(2 * MINUTE);
    expect(context.count(MIRA, 'startContainer')).toBe(3);
    expect(context.count(MIRA, 'notifyPush')).toBe(0);

    failSetup();
    context.clock.advance(60 * MINUTE);
    expect(context.count(MIRA, 'notifyPush')).toBe(1);
    expect(context.count(MIRA, 'startContainer')).toBe(3);
    expect(context.supervisor.status(MIRA)).toMatchObject({ state: 'error', nextAttempt: null });
  });

  it('§2.1: a new message during the wait starts at once and cancels the scheduled retry', () => {
    const context = setup();
    context.supervisor.dispatch(MIRA, { type: 'entryQueued', kind: 'message' });
    context.supervisor.dispatch(MIRA, {
      type: 'startFailed',
      startId: startIdOf(context.supervisor, MIRA),
      cause: 'taube-config',
    });

    context.clock.advance(10_000);
    startWorking(context, MIRA);
    context.clock.advance(MINUTE);

    expect(context.count(MIRA, 'startContainer')).toBe(2);
    expect(context.supervisor.status(MIRA).state).toBe('working');
  });

  it('§2: after an OOM during a turn there is no restart until a new message; it starts once', () => {
    const context = setup();
    startWorking(context, MIRA);
    context.supervisor.dispatch(MIRA, {
      type: 'containerExited',
      startId: startIdOf(context.supervisor, MIRA),
      cause: 'memory',
    });

    context.clock.advance(60 * MINUTE);
    expect(context.count(MIRA, 'startContainer')).toBe(1);

    startWorking(context, MIRA);
    context.supervisor.dispatch(MIRA, { type: 'turnEnded', nextEntry: null });
    expect(context.count(MIRA, 'startContainer')).toBe(2);
    expect(context.count(MIRA, 'runNextTurn')).toBe(2);
  });
});

describe('queue order', () => {
  it('§2: two messages and a routine on a stopped container give one start and three turns', () => {
    const { supervisor, count } = setup();
    supervisor.dispatch(MIRA, { type: 'entryQueued', kind: 'message' });
    supervisor.dispatch(MIRA, { type: 'entryQueued', kind: 'message' });
    supervisor.dispatch(MIRA, { type: 'entryQueued', kind: 'routine' });

    supervisor.dispatch(MIRA, {
      type: 'setupDone',
      startId: startIdOf(supervisor, MIRA),
      nextEntry: 'message',
    });
    supervisor.dispatch(MIRA, { type: 'turnEnded', nextEntry: 'message' });
    supervisor.dispatch(MIRA, { type: 'turnEnded', nextEntry: 'routine' });
    supervisor.dispatch(MIRA, { type: 'turnEnded', nextEntry: null });

    expect(count(MIRA, 'startContainer')).toBe(1);
    expect(count(MIRA, 'runNextTurn')).toBe(3);
    expect(supervisor.status(MIRA).state).toBe('ready');
  });
});

describe('slots', () => {
  it('§8.4: with maxRunning reached, the agent idle longest makes room', () => {
    const context = setup({ maxRunning: 2 });
    answerOneMessage(context, MIRA);
    context.clock.advance(5 * MINUTE);
    answerOneMessage(context, OTTO);
    context.clock.advance(MINUTE);

    context.supervisor.dispatch(LENA, { type: 'entryQueued', kind: 'message' });

    expect(context.supervisor.status(MIRA).state).toBe('stopped');
    expect(context.supervisor.status(OTTO).state).toBe('ready');
    expect(context.supervisor.status(LENA)).toMatchObject({ state: 'starting', phase: 'creating' });
    // The stop that makes room comes before the start that needs it.
    const order = context.changes.slice(-2).map(({ agentId, effects }) => [agentId, effects]);
    expect(order).toEqual([
      [MIRA, [{ type: 'stopContainer' }]],
      [LENA, [{ type: 'startContainer', startId: startIdOf(context.supervisor, LENA) }]],
    ]);
  });

  it('§8.4: a start waits while every running agent is active, then takes the first free slot', () => {
    const context = setup({ maxRunning: 2 });
    startWorking(context, MIRA);
    answerOneMessage(context, OTTO);
    context.supervisor.dispatch(OTTO, { type: 'subagentStarted', subagent: SUB_A });

    context.supervisor.dispatch(LENA, { type: 'entryQueued', kind: 'message' });
    expect(context.supervisor.status(LENA)).toMatchObject({ phase: 'waiting-for-slot' });
    expect(context.count(LENA, 'startContainer')).toBe(0);

    context.supervisor.dispatch(MIRA, { type: 'turnEnded', nextEntry: null });
    expect(context.supervisor.status(MIRA).state).toBe('stopped');
    expect(context.supervisor.status(OTTO).state).toBe('ready');
    expect(context.supervisor.status(LENA)).toMatchObject({ phase: 'creating' });
  });

  it('§8.4: a failed start frees its slot for a waiting start', () => {
    const context = setup({ maxRunning: 1 });
    context.supervisor.dispatch(MIRA, { type: 'entryQueued', kind: 'message' });
    context.supervisor.dispatch(OTTO, { type: 'entryQueued', kind: 'message' });
    expect(context.supervisor.status(OTTO)).toMatchObject({ phase: 'waiting-for-slot' });

    context.supervisor.dispatch(MIRA, {
      type: 'startFailed',
      startId: startIdOf(context.supervisor, MIRA),
      cause: 'login-missing',
    });

    expect(context.supervisor.status(OTTO)).toMatchObject({ phase: 'creating' });
  });

  it('§8.4: waiting starts get free slots in the order they asked', () => {
    const context = setup({ maxRunning: 1 });
    startWorking(context, MIRA);
    context.supervisor.dispatch(OTTO, { type: 'entryQueued', kind: 'message' });
    context.supervisor.dispatch(LENA, { type: 'entryQueued', kind: 'message' });

    context.supervisor.dispatch(MIRA, {
      type: 'containerExited',
      startId: startIdOf(context.supervisor, MIRA),
      cause: 'container-exited',
    });

    expect(context.supervisor.status(OTTO)).toMatchObject({ phase: 'creating' });
    expect(context.supervisor.status(LENA)).toMatchObject({ phase: 'waiting-for-slot' });
  });
});
