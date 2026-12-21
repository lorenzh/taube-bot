import { describe, expect, it } from 'bun:test';
import { createManualClock } from '@taube-bot/platform/server-kit';
import type { ContainerEffectType } from '@taube-bot/runtime/contracts';
import { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { createContainerSupervisor, type RuntimeChange } from './container-supervisor';
import { resolveIdleMinutes } from './idle';

const START = new Date('2026-03-01T10:00:00.000Z');
const MINUTE = 60_000;
const MIRA = AgentId.parse('mira');
const OTTO = AgentId.parse('otto');
const LENA = AgentId.parse('lena');
const SUB_A = TaubeSessionId.parse('sub-a');

interface SetupOptions {
  readonly maxRunning?: number;
  readonly globalIdleMinutes?: number;
  readonly agentIdleMinutes?: number | null;
}

function setup({
  maxRunning = 2,
  globalIdleMinutes = 20,
  agentIdleMinutes = null,
}: SetupOptions = {}) {
  const clock = createManualClock(START);
  const changes: RuntimeChange[] = [];
  const supervisor = createContainerSupervisor({
    clock,
    maxRunning: () => maxRunning,
    idleMinutesOf: () => resolveIdleMinutes(agentIdleMinutes, globalIdleMinutes),
    onChange: (change) => changes.push(change),
  });
  const effects = (agentId: AgentId): ContainerEffectType[] =>
    changes
      .filter((change) => change.agentId === agentId)
      .flatMap((change) => change.effects.map((effect) => effect.type));
  const count = (agentId: AgentId, type: ContainerEffectType) =>
    effects(agentId).filter((effect) => effect === type).length;
  return { clock, supervisor, changes, effects, count };
}

type Setup = ReturnType<typeof setup>;

/** A message starts the container; its turn runs and ends with an empty queue. */
function answerOneMessage({ supervisor }: Setup, agentId: AgentId) {
  supervisor.dispatch(agentId, { type: 'entryQueued', kind: 'message' });
  supervisor.dispatch(agentId, { type: 'setupDone', nextEntry: 'message' });
  supervisor.dispatch(agentId, { type: 'turnEnded', nextEntry: null });
}

function startWorking({ supervisor }: Setup, agentId: AgentId) {
  supervisor.dispatch(agentId, { type: 'entryQueued', kind: 'message' });
  supervisor.dispatch(agentId, { type: 'setupDone', nextEntry: 'message' });
}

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

describe('start retries', () => {
  it('§2: a failing setup retries after 30 s and 2 min, then pushes once and stays in error', () => {
    const context = setup();
    const failSetup = () =>
      context.supervisor.dispatch(MIRA, { type: 'startFailed', cause: 'setup-agent' });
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
    context.supervisor.dispatch(MIRA, { type: 'startFailed', cause: 'taube-config' });

    context.clock.advance(10_000);
    startWorking(context, MIRA);
    context.clock.advance(MINUTE);

    expect(context.count(MIRA, 'startContainer')).toBe(2);
    expect(context.supervisor.status(MIRA).state).toBe('working');
  });

  it('§2: after an OOM during a turn there is no restart until a new message; it starts once', () => {
    const context = setup();
    startWorking(context, MIRA);
    context.supervisor.dispatch(MIRA, { type: 'containerExited', cause: 'memory' });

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

    supervisor.dispatch(MIRA, { type: 'setupDone', nextEntry: 'message' });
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
      [LENA, [{ type: 'startContainer' }]],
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

    context.supervisor.dispatch(MIRA, { type: 'startFailed', cause: 'login-missing' });

    expect(context.supervisor.status(OTTO)).toMatchObject({ phase: 'creating' });
  });

  it('§8.4: waiting starts get free slots in the order they asked', () => {
    const context = setup({ maxRunning: 1 });
    startWorking(context, MIRA);
    context.supervisor.dispatch(OTTO, { type: 'entryQueued', kind: 'message' });
    context.supervisor.dispatch(LENA, { type: 'entryQueued', kind: 'message' });

    context.supervisor.dispatch(MIRA, { type: 'containerExited', cause: 'container-exited' });

    expect(context.supervisor.status(OTTO)).toMatchObject({ phase: 'creating' });
    expect(context.supervisor.status(LENA)).toMatchObject({ phase: 'waiting-for-slot' });
  });
});
