import type { SessionStatus, TurnDelta } from '@losoft/taube/contract';
import { LAUNCHER_CLIENT_ERROR } from '@taube-bot/platform/launcher-client';
import type { DispatchReceipt, TaubeResult, WaitedSession } from '@taube-bot/platform/taube';
import { ok, type RequestId } from '@taube-bot/shared/contracts';
import type { ChatTaube } from '../chat-dependencies';
import { pushStream } from './async-lines';
import {
  refusal,
  alreadyEnded,
  notFound,
  queuedFollowUp,
  RECORD_ERRORS,
  requestIdConflict,
  UNCERTAIN_FAILURES,
  type UncertainFailure,
} from './fake-refusals';
import {
  createFakeRuns,
  FINISHED,
  recordOf,
  turnOf,
  waitedOf,
  type FakeRun,
  type FakeRuns,
} from './fake-runs';

export type { FakeRun } from './fake-runs';

export interface FakeTaubeOptions {
  authRequired?: boolean;
  mcpRefused?: boolean;
  /** The adapter cannot load native sessions: follow-ups fail like `load_unsupported`. */
  loadFails?: boolean;
  /** Dispatches answer with this launcher failure. */
  dispatchFailure?: string;
  /** `sessions stop` fails this many times; `true` always. */
  stopFails?: boolean | number;
  /**
   * The next this many dispatch answers are lost on their way back
   * (`launcher-client.interrupted`), replays included; the first registers its run, and a
   * replay with the same request ID gets that receipt once an answer comes through.
   */
  loseReceipts?: number;
  /** Dispatches are refused as Taube refuses a request ID it cannot rule out. */
  dispatchRefusal?: UncertainFailure;
  /** `sessions list` fails this many times like an unreachable launcher; `true` always. */
  listFails?: boolean | number;
  /** `sessions list` throws, like a bug behind the client. */
  listThrows?: boolean;
}

type Call = { op: string; sessionId?: string; requestId?: string; prompt?: string };

interface Fake {
  readonly store: FakeRuns;
  readonly calls: Call[];
  readonly options: FakeTaubeOptions;
  /** Receipts by request ID with the job they name, for Taube's receipt replay. */
  readonly receipts: Map<string, { readonly job: string; readonly receipt: DispatchReceipt }>;
  lostReceipts: number;
  failedStops: number;
  failedLists: number;
}

/**
 * Taube's receipt replay (parallel jobs guide): the same request ID with the same job gets
 * the same receipt, another job under it `request_id_conflict`; a new ID runs `start`.
 */
function named(fake: Fake, requestId: string, job: string, start: () => DispatchReceipt) {
  const known = fake.receipts.get(requestId);
  if (known !== undefined && known.job !== job) return requestIdConflict(requestId);
  const receipt = known?.receipt ?? start();
  fake.receipts.set(requestId, { job, receipt });
  if (fake.lostReceipts < (fake.options.loseReceipts ?? 0)) {
    fake.lostReceipts += 1;
    return failure(LAUNCHER_CLIENT_ERROR.interrupted);
  }
  return ok(receipt);
}

const failure = (code: string) => ({ ok: false as const, code }) as never;

function dispatchCalls(fake: Fake) {
  const { store, calls, options } = fake;
  return {
    async dispatchNew({ requestId, prompt, target }) {
      calls.push({ op: 'dispatchNew', requestId, prompt });
      if (options.authRequired) return refusal('Authentication required.', 'auth_required');
      if (options.mcpRefused) return refusal('Registration refused.', 'mcp_registration_failed');
      if (options.dispatchFailure !== undefined) return failure(options.dispatchFailure);
      if (options.dispatchRefusal !== undefined)
        return UNCERTAIN_FAILURES[options.dispatchRefusal]();
      const job = JSON.stringify({ prompt, target });
      return named(fake, requestId, job, () => ({
        sessionId: store.register(requestId, prompt).id,
        status: 'registered',
      }));
    },
    async dispatchFollowUp({ sessionId, requestId, prompt }) {
      calls.push({ op: 'dispatchFollowUp', sessionId, requestId, prompt });
      const job = JSON.stringify({ prompt, sessionId });
      if (fake.receipts.has(requestId)) return named(fake, requestId, job, () => never());
      const source = store.runs.get(sessionId);
      if (source === undefined) return notFound(sessionId);
      if (!FINISHED.has(source.status)) return queuedFollowUp(sessionId);
      return named(fake, requestId, job, () => {
        const run = store.register(requestId, prompt, sessionId);
        if (options.loadFails === true) {
          run.turnNumber = undefined;
          store.end(run, 'failed', {
            failureCode: 'load_unsupported',
            error: RECORD_ERRORS.loadUnsupported,
          });
        }
        return { sessionId: run.id, status: 'registered', resumedFromSessionId: sessionId };
      });
    },
  } satisfies Pick<ChatTaube, 'dispatchNew' | 'dispatchFollowUp'>;
}

const never = (): never => {
  throw new Error('a known request ID never starts a run');
};

function untilEnd(run: FakeRun, signal: AbortSignal | undefined) {
  return new Promise<void>((resolve) => {
    run.waiters.push(resolve);
    signal?.addEventListener('abort', () => resolve(), { once: true });
  });
}

/** Counts down a `boolean | number` failure option; `true` fails every time. */
function failsNow(setting: boolean | number | undefined, failed: number): boolean {
  if (setting === true) return true;
  return typeof setting === 'number' && failed < setting;
}

function stopOf(fake: Fake, sessionId: string) {
  const run = fake.store.runs.get(sessionId as FakeRun['id']);
  if (failsNow(fake.options.stopFails, fake.failedStops)) {
    fake.failedStops += 1;
    return failure(LAUNCHER_CLIENT_ERROR.unreachable);
  }
  if (run === undefined) return notFound(sessionId);
  // Taube closes the record of a run whose runner is gone.
  if (run.ownerLost) return ok({ sessionId: run.id, status: 'interrupted' as const });
  if (FINISHED.has(run.status)) return alreadyEnded(sessionId, run.status);
  fake.store.end(run, 'interrupted', { error: RECORD_ERRORS.stopped });
  return ok({ sessionId: run.id, status: 'stopping' as const });
}

/**
 * `sessions turns --watch --deltas`: a snapshot, the run's lines, and at its end `turn_end`
 * and the session's status; then the command exits 0. A run that has ended gets its snapshot
 * and status only.
 */
function deltaStream(run: FakeRun, signal: AbortSignal | undefined) {
  const stream = pushStream<TurnDelta>(signal);
  const turns = run.turnNumber === undefined ? [] : [turnOf(run)];
  stream.push({ type: 'snapshot', seq: 0, sessionId: run.id, available: true, turns });
  if (FINISHED.has(run.status)) {
    stream.push({ type: 'session', seq: 1, status: run.status, available: true });
    stream.end();
  } else run.watchers.push(stream);
  const items = (async function* () {
    for await (const value of stream.items) yield { type: 'value' as const, value };
    if (signal?.aborted !== true) yield { type: 'exit' as const, exitCode: 0, stderr: '' };
  })();
  return ok({ items, stop: async () => ok(undefined) });
}

/** The stream opens, as every exec does; Taube then exits 1 because it knows no such session. */
function refusedStream(sessionId: string) {
  const { exitCode, stderr } = notFound(sessionId);
  const items = (async function* () {
    yield { type: 'exit' as const, exitCode, stderr };
  })();
  return ok({ items, stop: async () => ok(undefined) });
}

function sessionCalls(fake: Fake) {
  const { store, calls } = fake;
  return {
    async watchDeltas({ sessionId }, signal) {
      calls.push({ op: 'watchDeltas', sessionId });
      const run = store.runs.get(sessionId);
      return run === undefined ? refusedStream(sessionId) : deltaStream(run, signal);
    },
    async waitForSession({ sessionId, signal }): Promise<TaubeResult<WaitedSession[]>> {
      calls.push({ op: 'waitForSession', sessionId });
      const run = store.runs.get(sessionId);
      if (run === undefined) return notFound(sessionId);
      if (!FINISHED.has(run.status)) await untilEnd(run, signal);
      if (!FINISHED.has(run.status)) return failure(LAUNCHER_CLIENT_ERROR.aborted);
      return ok([waitedOf(run)]);
    },
    async listSessions({ status }) {
      calls.push({ op: 'listSessions' });
      if (fake.options.listThrows === true) throw new Error('the list broke');
      if (failsNow(fake.options.listFails, fake.failedLists)) {
        fake.failedLists += 1;
        return failure(LAUNCHER_CLIENT_ERROR.unreachable);
      }
      const records = [...store.runs.values()].map(recordOf);
      return ok(status === undefined ? records : records.filter((run) => run.status === status));
    },
    async stopSession({ sessionId }) {
      calls.push({ op: 'stopSession', sessionId });
      return stopOf(fake, sessionId);
    },
  } satisfies Pick<ChatTaube, 'watchDeltas' | 'waitForSession' | 'stopSession' | 'listSessions'>;
}

/** What a test does to the fake's runs, as the agent and the container would. */
function runControls(store: FakeRuns) {
  return {
    /** The answer of a run grows by `text`, as a `text` delta line. */
    say(sessionId: string, text: string) {
      const run = store.get(sessionId);
      run.text += text;
      const turn = run.turnNumber ?? 1;
      const line = { type: 'text' as const, seq: 1, turn, index: 0, responseAppend: text };
      run.watchers.forEach((watcher) => watcher.push(line));
    },
    rejectMemoryTools(sessionId: string) {
      const run = store.get(sessionId);
      run.turnNumber = undefined;
      store.end(run, 'failed', { failureCode: 'mcp_registration_failed' });
    },
    finish(sessionId: string, status: SessionStatus = 'completed') {
      store.end(store.get(sessionId), status);
    },
    /**
     * The run's runner was killed, as by a hard container stop: Taube reports the run
     * `interrupted` with `owner_lost` (measured against the real CLI).
     */
    killRunner(sessionId: string) {
      const run = store.get(sessionId);
      run.ownerLost = true;
      store.end(run, 'interrupted', { failureCode: 'owner_lost', error: RECORD_ERRORS.ownerLost });
    },
  };
}

/**
 * Taube's CLI for the chat's tests, with its rules: a request ID names one job, a follow-up
 * with a request ID to a run that still runs is refused (a queued follow-up cannot claim
 * one), `sessions wait` returns only at the run's end, and a stream ends with its session.
 */
export function createFakeTaube(options: FakeTaubeOptions = {}) {
  const fake: Fake = {
    ...{ store: createFakeRuns(), calls: [], options, receipts: new Map() },
    ...{ lostReceipts: 0, failedStops: 0, failedLists: 0 },
  };
  const taube: ChatTaube = { ...dispatchCalls(fake), ...sessionCalls(fake) };
  const { store } = fake;

  /** The run with this ID, `undefined` before its dispatch. */
  const run = (sessionId: string) => store.runs.get(sessionId as FakeRun['id']);

  /**
   * The server process died: its open streams and waits never hear from Taube again, while
   * the runs go on.
   */
  function disconnect() {
    for (const each of store.runs.values()) {
      each.watchers.splice(0);
      each.waiters.splice(0);
    }
  }

  /** A dispatch registers its run only now, e.g. one the old process sent late. */
  const register = (requestId: RequestId, prompt: string) => store.register(requestId, prompt);

  return {
    ...{ taube, runs: store.runs, run, calls: fake.calls, disconnect, options, register },
    ...runControls(store),
  };
}

export type FakeTaube = ReturnType<typeof createFakeTaube>;
