import type { SessionStatus, TurnDelta } from '@losoft/taube/contract';
import type { WaitedSession } from '@taube-bot/platform/taube';
import type { RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import type { PushStream } from './async-lines';

/** One run as the fake keeps it: like a Taube session record and its turn. */
export interface FakeRun {
  readonly id: TaubeSessionId;
  readonly requestId: RequestId;
  readonly prompt: string;
  readonly from: TaubeSessionId | undefined;
  status: SessionStatus;
  text: string;
  failureCode: string | undefined;
  /** `undefined` when no turn was recorded, e.g. the session could not be loaded. */
  turnNumber: number | undefined;
  readonly watchers: PushStream<TurnDelta>[];
  readonly waiters: (() => void)[];
}

export const FINISHED = new Set<SessionStatus>(['completed', 'failed', 'interrupted']);

/** The runs of the fake Taube, numbered `run-1`, `run-2`, … in dispatch order. */
export function createFakeRuns() {
  const runs = new Map<TaubeSessionId, FakeRun>();
  return {
    runs,
    register(requestId: RequestId, prompt: string, from?: TaubeSessionId): FakeRun {
      const id = `run-${runs.size + 1}` as TaubeSessionId;
      const run: FakeRun = {
        ...{ id, requestId, prompt, from, status: 'running', text: '', failureCode: undefined },
        ...{ turnNumber: 1, watchers: [], waiters: [] },
      };
      runs.set(id, run);
      return run;
    },
    /** Ends the run: its delta streams end and its waits return. */
    end(run: FakeRun, status: SessionStatus, failureCode?: string) {
      run.status = status;
      run.failureCode = failureCode;
      run.watchers.forEach((watcher) => watcher.end());
      run.waiters.splice(0).forEach((wake) => wake());
    },
    get(sessionId: string): FakeRun {
      const run = runs.get(sessionId as TaubeSessionId);
      if (run === undefined) throw new Error(`no run ${sessionId}`);
      return run;
    },
  };
}

export type FakeRuns = ReturnType<typeof createFakeRuns>;

export const turnOf = (run: FakeRun) => ({
  number: 1,
  startedAt: '2026-12-21T09:00:00.000Z',
  prompt: run.prompt,
  response: run.text,
  omittedEvents: 0,
  status: run.status,
  firstOutputAt: null,
  finishedAt: null,
  stopReason: null,
});

/** The record `sessions wait --include-result` prints for the run. */
export function recordOf(run: FakeRun): WaitedSession {
  return {
    ...{ id: run.id, requestId: run.requestId, acpSessionId: 'acp-1', target: 'codex' },
    ...{ cwd: '/workspace', dispatcher: 'taube-bot:research', status: run.status },
    startedAt: '2026-12-21T09:00:00.000Z',
    finishedAt: '2026-12-21T09:01:00.000Z',
    exitCode: run.status === 'completed' ? 0 : 1,
    selection: {
      requested: { model: null, effort: null },
      confirmed: { model: null, effort: null },
    },
    ...(run.failureCode === undefined ? {} : { failure: { code: run.failureCode } }),
    result: run.status === 'completed' ? run.text : null,
    ...(run.turnNumber === undefined ? {} : { turnNumber: run.turnNumber }),
  } as WaitedSession;
}
