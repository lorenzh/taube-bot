import { describe, expect, it } from 'bun:test';
import type { ContainerStatus, StatusOf } from '@taube-bot/runtime/contracts';
import { transition } from './transition';

const STOPPED: ContainerStatus = { state: 'stopped' };
const WAITING_FOR_SLOT = {
  state: 'starting',
  phase: 'waiting-for-slot',
  attempt: 0,
  startId: null,
} as const;
const START_ID = 7;
const SETUP = { state: 'starting', phase: 'setup-agent', attempt: 0, startId: START_ID } as const;
const READY: StatusOf<'ready'> = { state: 'ready', startId: START_ID, subagents: [], vaultRuns: 0 };
const WORKING: StatusOf<'working'> = { ...READY, state: 'working' };

function startError(nextAttempt: number | null): StatusOf<'error'> {
  return { state: 'error', cause: 'setup-agent', during: 'start', nextAttempt };
}

describe('transition from stopped', () => {
  it.each(['message', 'routine'] as const)(
    '§2.1: a %s entry starts the container and resets the idle timer',
    (kind) => {
      expect(transition(STOPPED, { type: 'entryQueued', kind })).toEqual({
        status: WAITING_FOR_SLOT,
        effects: [{ type: 'requestSlot' }, { type: 'resetIdle' }],
      });
    },
  );

  it('§2.3: a subagent entry never starts the container and is discarded', () => {
    expect(transition(STOPPED, { type: 'entryQueued', kind: 'subagent' })).toEqual({
      status: STOPPED,
      effects: [{ type: 'discardEntry' }],
    });
  });
});

describe('transition in starting', () => {
  it('§8.4: a granted slot creates and starts the container', () => {
    expect(transition(WAITING_FOR_SLOT, { type: 'slotGranted', startId: START_ID })).toEqual({
      status: { state: 'starting', phase: 'creating', attempt: 0, startId: START_ID },
      effects: [{ type: 'startContainer', startId: START_ID }],
    });
  });

  it('§8.4: a second slot for a start that has one changes nothing', () => {
    expect(transition(SETUP, { type: 'slotGranted', startId: 8 })).toEqual({
      status: SETUP,
      effects: [],
    });
  });

  it('§2.2: the exit of an earlier container is no failure of this start', () => {
    expect(
      transition(SETUP, { type: 'containerExited', startId: 6, cause: 'container-exited' }),
    ).toEqual({
      status: SETUP,
      effects: [],
    });
  });

  it('§2.2: a reported phase becomes the sub-phase', () => {
    const creating = { ...SETUP, phase: 'creating' } as const;

    expect(
      transition(creating, { type: 'startProgressed', startId: START_ID, phase: 'setup-global' }),
    ).toEqual({
      status: { ...SETUP, phase: 'setup-global' },
      effects: [],
    });
  });

  it('§2.1: setup done with an empty queue goes to ready and resets the idle timer', () => {
    expect(transition(SETUP, { type: 'setupDone', startId: START_ID, nextEntry: null })).toEqual({
      status: READY,
      effects: [{ type: 'resetIdle' }],
    });
  });

  it('§2.1: setup done with a waiting entry goes to working and runs it', () => {
    expect(
      transition(SETUP, { type: 'setupDone', startId: START_ID, nextEntry: 'message' }),
    ).toEqual({
      status: WORKING,
      effects: [{ type: 'runNextTurn' }, { type: 'resetIdle' }],
    });
  });

  it('§2.1: a message while starting waits and resets the idle timer', () => {
    expect(transition(SETUP, { type: 'entryQueued', kind: 'message' })).toEqual({
      status: SETUP,
      effects: [{ type: 'resetIdle' }],
    });
  });

  it('§2.3: a subagent entry that falls due while starting is discarded', () => {
    expect(transition(SETUP, { type: 'entryQueued', kind: 'subagent' })).toEqual({
      status: SETUP,
      effects: [{ type: 'discardEntry' }],
    });
  });

  it.each([
    'container',
    'memory',
    'taube-config',
    'setup-global',
    'setup-agent',
    'login-missing',
    'session-mode-missing',
  ] as const)('§2.2: a start error (%s) stops the container and retries after 30 s', (cause) => {
    expect(transition(SETUP, { type: 'startFailed', startId: START_ID, cause })).toEqual({
      status: { state: 'error', cause, during: 'start', nextAttempt: 1 },
      effects: [{ type: 'stopContainer' }, { type: 'scheduleRetry', attempt: 1, delayMs: 30_000 }],
    });
  });

  it('§2.2: a container that exits while starting is a start error', () => {
    expect(
      transition(SETUP, { type: 'containerExited', startId: START_ID, cause: 'memory' }),
    ).toEqual({
      status: { state: 'error', cause: 'memory', during: 'start', nextAttempt: 1 },
      effects: [{ type: 'stopContainer' }, { type: 'scheduleRetry', attempt: 1, delayMs: 30_000 }],
    });
  });

  it('§2.2: the first retry that fails schedules the second after 2 min', () => {
    const retry = { ...SETUP, attempt: 1 } as const;

    expect(
      transition(retry, { type: 'startFailed', startId: START_ID, cause: 'setup-agent' }),
    ).toEqual({
      status: startError(2),
      effects: [{ type: 'stopContainer' }, { type: 'scheduleRetry', attempt: 2, delayMs: 120_000 }],
    });
  });

  it('§2.2: the second retry that fails sends a push and retries no more', () => {
    const retry = { ...SETUP, attempt: 2 } as const;

    expect(
      transition(retry, { type: 'startFailed', startId: START_ID, cause: 'setup-agent' }),
    ).toEqual({
      status: startError(null),
      effects: [{ type: 'stopContainer' }, { type: 'notifyPush', cause: 'setup-agent' }],
    });
  });
});

describe('transition from error', () => {
  it('§2.2: the scheduled automatic retry starts the container again', () => {
    expect(transition(startError(2), { type: 'retryDue' })).toEqual({
      status: { ...WAITING_FOR_SLOT, attempt: 2 },
      effects: [{ type: 'requestSlot' }, { type: 'resetIdle' }],
    });
  });

  it.each(['message', 'routine'] as const)(
    '§2.1: a %s entry starts again with fresh retries and cancels the pending one',
    (kind) => {
      expect(transition(startError(1), { type: 'entryQueued', kind })).toEqual({
        status: WAITING_FOR_SLOT,
        effects: [{ type: 'cancelRetry' }, { type: 'requestSlot' }, { type: 'resetIdle' }],
      });
    },
  );

  it('§2.1: "Erneut versuchen" starts again after the retries ran out', () => {
    expect(transition(startError(null), { type: 'retryRequested' })).toEqual({
      status: WAITING_FOR_SLOT,
      effects: [{ type: 'requestSlot' }, { type: 'resetIdle' }],
    });
  });

  it('§2.1: "Erneut versuchen" also restarts after a runtime error', () => {
    const oom = { state: 'error', cause: 'memory', during: 'run', nextAttempt: null } as const;

    expect(transition(oom, { type: 'retryRequested' }).status).toEqual(WAITING_FOR_SLOT);
  });

  it('§2.3: a subagent entry never starts a container in error and is discarded', () => {
    expect(transition(startError(null), { type: 'entryQueued', kind: 'subagent' })).toEqual({
      status: startError(null),
      effects: [{ type: 'discardEntry' }],
    });
  });
});

it('opens a live workspace without enqueuing a model turn', () => {
  expect(transition(STOPPED, { type: 'liveRequested' }).status).toEqual(WAITING_FOR_SLOT);
  expect(transition(READY, { type: 'liveRequested' })).toEqual({
    status: READY,
    effects: [{ type: 'resetIdle' }],
  });
});
