import type { SessionRecord, SessionStatus, TurnDelta } from '@losoft/taube/contract';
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
  /** Taube's `error` of a failed or interrupted run. */
  error: string | undefined;
  /** Its runner was killed: Taube reports `owner_lost` and closes the record on a stop. */
  ownerLost: boolean;
  /** `undefined` when no turn was recorded, e.g. the session could not be loaded. */
  turnNumber: number | undefined;
  readonly watchers: PushStream<TurnDelta>[];
  readonly waiters: (() => void)[];
}

export const FINISHED = new Set<SessionStatus>(['completed', 'failed', 'interrupted']);

/** How a run ended besides its status, as Taube records it. */
export interface Ending {
  readonly failureCode?: string;
  readonly error?: string;
}

/** Exit codes of Taube's records: 130 for an interrupted run, as for SIGINT. */
const EXIT_CODES: Partial<Record<SessionStatus, number>> = {
  completed: 0,
  failed: 1,
  interrupted: 130,
};

/** The last lines of a delta stream when its run ends: `turn_end`, then the session's status. */
function endLines(run: FakeRun): TurnDelta[] {
  const session = { type: 'session', seq: 0, status: run.status, available: true } as const;
  if (run.turnNumber === undefined) return [session];
  const turnEnd = {
    ...{ type: 'turn_end', seq: 0, turn: run.turnNumber, status: run.status },
    ...{ finishedAt: '2026-12-21T09:01:00.000Z', stopReason: null },
  } as const;
  return [turnEnd, session] as TurnDelta[];
}

/** The runs of the fake Taube, numbered `run-1`, `run-2`, … in dispatch order. */
export function createFakeRuns() {
  const runs = new Map<TaubeSessionId, FakeRun>();
  return {
    runs,
    register(requestId: RequestId, prompt: string, from?: TaubeSessionId): FakeRun {
      const id = `run-${runs.size + 1}` as TaubeSessionId;
      const run: FakeRun = {
        ...{ id, requestId, prompt, from, status: 'running', text: '', failureCode: undefined },
        ...{ error: undefined, ownerLost: false, turnNumber: 1, watchers: [], waiters: [] },
      };
      runs.set(id, run);
      return run;
    },
    /** Ends the run: its delta streams end and its waits return. */
    end(run: FakeRun, status: SessionStatus, ending: Ending = {}) {
      run.status = status;
      run.failureCode = ending.failureCode;
      run.error = ending.error;
      const last = endLines(run);
      run.watchers.forEach((watcher) => {
        last.forEach((line) => watcher.push(line));
        watcher.end();
      });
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
  number: run.turnNumber ?? 1,
  startedAt: '2026-12-21T09:00:00.000Z',
  prompt: run.prompt,
  response: run.text,
  omittedEvents: 0,
  status: run.status,
  firstOutputAt: null,
  finishedAt: null,
  stopReason: null,
});

/** The record of `sessions list`. */
export function recordOf(run: FakeRun): SessionRecord {
  const finished = FINISHED.has(run.status);
  return {
    ...{ id: run.id, requestId: run.requestId, acpSessionId: 'acp-1', target: 'codex' },
    ...{ cwd: '/workspace', dispatcher: 'taube-bot:research', status: run.status },
    startedAt: '2026-12-21T09:00:00.000Z',
    finishedAt: finished ? '2026-12-21T09:01:00.000Z' : null,
    exitCode: EXIT_CODES[run.status] ?? null,
    selection: {
      requested: { model: null, effort: null },
      confirmed: { model: null, effort: null },
    },
    ...(run.from === undefined ? {} : { resumedFromSessionId: run.from }),
    ...(run.failureCode === undefined ? {} : { failure: { code: run.failureCode } }),
    ...(run.error === undefined ? {} : { error: run.error }),
  } as SessionRecord;
}

/**
 * The record `sessions wait --include-result` prints: the run's latest turn number, null
 * without a turn, and the answer as a `final` result only for a completed run.
 */
export function waitedOf(run: FakeRun): WaitedSession {
  const turnNumber = run.turnNumber ?? null;
  const result =
    run.status === 'completed' && turnNumber !== null
      ? { turnNumber, source: 'final', text: run.text }
      : null;
  return { ...recordOf(run), turnNumber, result };
}
