import { describe, expect, it } from 'bun:test';
import type { ContainerStatus, StatusOf } from '@taube-bot/runtime/contracts';
import { TaubeSessionId } from '@taube-bot/shared/contracts';
import { transition } from './transition';

const STOPPED: ContainerStatus = { state: 'stopped' };
const START_ID = 7;
const READY: StatusOf<'ready'> = { state: 'ready', startId: START_ID, subagents: [], vaultRuns: 0 };
const WORKING: StatusOf<'working'> = { ...READY, state: 'working' };
const SUB_A = TaubeSessionId.parse('sub-a');
const SUB_B = TaubeSessionId.parse('sub-b');
const SUB_C = TaubeSessionId.parse('sub-c');

describe('transition in ready', () => {
  it.each(['message', 'routine', 'subagent'] as const)(
    '§2.1: a %s entry runs a turn and resets the idle timer',
    (kind) => {
      expect(transition(READY, { type: 'entryQueued', kind })).toEqual({
        status: WORKING,
        effects: [{ type: 'runNextTurn' }, { type: 'resetIdle' }],
      });
    },
  );

  it('§2.1: a vault run that starts or ends stays ready and resets the idle timer', () => {
    const started = transition(READY, { type: 'vaultRunStarted' });
    const ended = transition(started.status, { type: 'vaultRunEnded' });

    expect(started).toEqual({
      status: { ...READY, vaultRuns: 1 },
      effects: [{ type: 'resetIdle' }],
    });
    expect(ended).toEqual({ status: READY, effects: [{ type: 'resetIdle' }] });
  });

  it('§2.1: idle time reached with nothing running stops the container', () => {
    expect(transition(READY, { type: 'idleTimeReached' })).toEqual({
      status: STOPPED,
      effects: [{ type: 'stopContainer' }],
    });
  });

  it('§2.1: idle time reached during a vault run does not stop', () => {
    const vaultRun = { ...READY, vaultRuns: 1 };

    expect(transition(vaultRun, { type: 'idleTimeReached' })).toEqual({
      status: vaultRun,
      effects: [],
    });
  });

  it('§2.1: idle time reached while a sub-agent runs or is queued does not stop', () => {
    const subagent = { ...READY, subagents: [SUB_A] };

    expect(transition(subagent, { type: 'idleTimeReached' })).toEqual({
      status: subagent,
      effects: [],
    });
  });

  it('§8.4: an evicted agent stops its container', () => {
    expect(transition(READY, { type: 'evicted' })).toEqual({
      status: STOPPED,
      effects: [{ type: 'stopContainer' }],
    });
  });

  it.each(['container-exited', 'memory'] as const)(
    '§2.1: a container that ends (%s) goes to error and aborts its sub-agents',
    (cause) => {
      const subagents = { ...READY, subagents: [SUB_A] };

      expect(transition(subagents, { type: 'containerExited', startId: START_ID, cause })).toEqual({
        status: { state: 'error', cause, during: 'run', nextAttempt: null },
        effects: [{ type: 'abortSubagents', subagents: [SUB_A] }, { type: 'stopContainer' }],
      });
    },
  );
});

describe('transition with sub-agents', () => {
  it.each([READY, WORKING])('§2.1: a sub-agent that starts in $state is tracked', (status) => {
    expect(transition(status, { type: 'subagentStarted', subagent: SUB_A })).toEqual({
      status: { ...status, subagents: [SUB_A] },
      effects: [{ type: 'resetIdle' }],
    });
  });

  it.each([READY, WORKING])('§2.1: a sub-agent that ends in $state is released', (status) => {
    const running = { ...status, subagents: [SUB_A, SUB_B] };

    expect(transition(running, { type: 'subagentEnded', subagent: SUB_A })).toEqual({
      status: { ...status, subagents: [SUB_B] },
      effects: [{ type: 'resetIdle' }],
    });
  });

  it('§2.4: a sub-agent reported again by a snapshot is tracked once', () => {
    const running = { ...READY, subagents: [SUB_A] };

    expect(transition(running, { type: 'subagentStarted', subagent: SUB_A }).status).toEqual(
      running,
    );
  });

  it.each([READY, WORKING])(
    '§2.1: a sub-agent past its time limit in $state is stopped and no longer counts',
    (status) => {
      const running = { ...status, subagents: [SUB_A] };

      expect(transition(running, { type: 'subagentTimedOut', subagent: SUB_A })).toEqual({
        status,
        effects: [{ type: 'stopSubagent', subagent: SUB_A }, { type: 'resetIdle' }],
      });
    },
  );
});

describe('transition in working', () => {
  it('§2.3: a message during a turn waits; only one main-agent turn runs', () => {
    expect(transition(WORKING, { type: 'entryQueued', kind: 'message' })).toEqual({
      status: WORKING,
      effects: [{ type: 'resetIdle' }],
    });
  });

  it('§2.1: a turn that ends with an empty queue goes to ready', () => {
    const subagents = { ...WORKING, subagents: [SUB_A] };

    expect(transition(subagents, { type: 'turnEnded', nextEntry: null })).toEqual({
      status: { ...READY, subagents: [SUB_A] },
      effects: [{ type: 'resetIdle' }],
    });
  });

  it('§2.1: a turn that ends with a waiting entry runs the next turn', () => {
    expect(transition(WORKING, { type: 'turnEnded', nextEntry: 'routine' })).toEqual({
      status: WORKING,
      effects: [{ type: 'runNextTurn' }, { type: 'resetIdle' }],
    });
  });

  it.each(['user', 'time-limit'] as const)(
    '§2.1: a turn aborted by %s goes to ready; sub-agents keep running',
    (reason) => {
      const subagents = { ...WORKING, subagents: [SUB_A] };

      expect(transition(subagents, { type: 'turnAborted', reason, nextEntry: null })).toEqual({
        status: { ...READY, subagents: [SUB_A] },
        effects: [{ type: 'abortRunningTurn', reason }, { type: 'resetIdle' }],
      });
    },
  );

  it('§2.3: waiting entries stay after "Stopp" and run next', () => {
    expect(
      transition(WORKING, { type: 'turnAborted', reason: 'user', nextEntry: 'message' }),
    ).toEqual({
      status: WORKING,
      effects: [
        { type: 'abortRunningTurn', reason: 'user' },
        { type: 'runNextTurn' },
        { type: 'resetIdle' },
      ],
    });
  });

  it('§2: an OOM with three sub-agents aborts turn and sub-agents, without a retry', () => {
    const subagents = { ...WORKING, subagents: [SUB_A, SUB_B, SUB_C] };

    expect(
      transition(subagents, { type: 'containerExited', startId: START_ID, cause: 'memory' }),
    ).toEqual({
      status: { state: 'error', cause: 'memory', during: 'run', nextAttempt: null },
      effects: [
        { type: 'abortRunningTurn', reason: 'memory' },
        { type: 'abortSubagents', subagents: [SUB_A, SUB_B, SUB_C] },
        { type: 'discardWaitingSubagentEntries' },
        { type: 'stopContainer' },
      ],
    });
  });

  it('§2.1: a container that exits during a turn aborts the turn', () => {
    expect(
      transition(WORKING, {
        type: 'containerExited',
        startId: START_ID,
        cause: 'container-exited',
      }),
    ).toEqual({
      status: { state: 'error', cause: 'container-exited', during: 'run', nextAttempt: null },
      effects: [
        { type: 'abortRunningTurn', reason: 'container-exited' },
        { type: 'discardWaitingSubagentEntries' },
        { type: 'stopContainer' },
      ],
    });
  });
});

describe('transition with late events', () => {
  it('§2.1: the late exit of the container before a restart leaves the new one running', () => {
    expect(
      transition(READY, { type: 'containerExited', startId: 6, cause: 'container-exited' }),
    ).toEqual({
      status: READY,
      effects: [],
    });
  });

  it('§2.4: a vault run end reported twice does not count below zero', () => {
    expect(transition(READY, { type: 'vaultRunEnded' })).toEqual({
      status: READY,
      effects: [{ type: 'resetIdle' }],
    });
  });

  it('§2.1: the turn end Taube reports after "Stopp" changes nothing', () => {
    expect(transition(READY, { type: 'turnEnded', nextEntry: null })).toEqual({
      status: READY,
      effects: [],
    });
  });

  it('§2.1: the exit event of a container the server stopped changes nothing', () => {
    expect(
      transition(STOPPED, {
        type: 'containerExited',
        startId: START_ID,
        cause: 'container-exited',
      }),
    ).toEqual({
      status: STOPPED,
      effects: [],
    });
  });

  it('§2.1: the end of a turn whose container already failed changes nothing', () => {
    const oom = { state: 'error', cause: 'memory', during: 'run', nextAttempt: null } as const;

    expect(transition(oom, { type: 'turnEnded', nextEntry: null })).toEqual({
      status: oom,
      effects: [],
    });
  });
});
