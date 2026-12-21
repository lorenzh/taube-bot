import type { SessionStatus, TurnDelta } from '@losoft/taube/contract';
import { LAUNCHER_CLIENT_ERROR } from '@taube-bot/platform/launcher-client';
import {
  TAUBE_ERROR,
  type DispatchReceipt,
  type TaubeResult,
  type WaitedSession,
} from '@taube-bot/platform/taube';
import { ok, type RequestId } from '@taube-bot/shared/contracts';
import type { ChatTaube } from '../chat-dependencies';
import { pushStream } from './async-lines';
import {
  createFakeRuns,
  FINISHED,
  recordOf,
  turnOf,
  type FakeRun,
  type FakeRuns,
} from './fake-runs';

export type { FakeRun } from './fake-runs';

export interface FakeTaubeOptions {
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
  /** Dispatches fail with exit 1 and this stderr, e.g. `taube: request_start_uncertain: …`. */
  dispatchStderr?: string;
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

const REQUEST_ID_CONFLICT = {
  ok: false as const,
  code: TAUBE_ERROR.commandFailed,
  exitCode: 1,
  stderr: 'taube: request_id_conflict: the request ID names another job.',
};

/**
 * Taube's receipt replay (parallel jobs guide): the same request ID with the same job gets
 * the same receipt, another job under it `request_id_conflict`; a new ID runs `start`.
 */
function named(fake: Fake, requestId: string, job: string, start: () => DispatchReceipt) {
  const known = fake.receipts.get(requestId);
  if (known !== undefined && known.job !== job) return REQUEST_ID_CONFLICT;
  const receipt = known?.receipt ?? start();
  fake.receipts.set(requestId, { job, receipt });
  if (fake.lostReceipts < (fake.options.loseReceipts ?? 0)) {
    fake.lostReceipts += 1;
    return failure(LAUNCHER_CLIENT_ERROR.interrupted);
  }
  return ok(receipt);
}

const failure = (code: string) => ({ ok: false as const, code }) as never;
const QUEUED_FOLLOW_UP = {
  ok: false as const,
  code: TAUBE_ERROR.commandFailed,
  exitCode: 1,
  stderr: 'A queued follow-up cannot claim --request-id.',
};

function dispatchCalls(fake: Fake) {
  const { store, calls, options } = fake;
  return {
    async dispatchNew({ requestId, prompt, target }) {
      calls.push({ op: 'dispatchNew', requestId, prompt });
      if (options.dispatchFailure !== undefined) return failure(options.dispatchFailure);
      if (options.dispatchStderr !== undefined) {
        return {
          ok: false,
          code: TAUBE_ERROR.commandFailed,
          exitCode: 1,
          stderr: options.dispatchStderr,
        };
      }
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
      if (source === undefined || !FINISHED.has(source.status)) return QUEUED_FOLLOW_UP;
      return named(fake, requestId, job, () => {
        const run = store.register(requestId, prompt, sessionId);
        if (options.loadFails === true) {
          run.turnNumber = undefined;
          store.end(run, 'failed', 'load_unsupported');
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

function refusesStop(fake: Fake) {
  const { stopFails } = fake.options;
  if (stopFails === true) return true;
  if (typeof stopFails !== 'number' || fake.failedStops >= stopFails) return false;
  fake.failedStops += 1;
  return true;
}

function refusesList(fake: Fake) {
  const { listFails } = fake.options;
  if (listFails === true) return true;
  if (typeof listFails !== 'number' || fake.failedLists >= listFails) return false;
  fake.failedLists += 1;
  return true;
}

function sessionCalls(fake: Fake) {
  const { store, calls } = fake;
  return {
    async watchDeltas({ sessionId }, signal) {
      calls.push({ op: 'watchDeltas', sessionId });
      const run = store.runs.get(sessionId);
      if (run === undefined) return failure(TAUBE_ERROR.commandFailed);
      const stream = pushStream<TurnDelta>(signal);
      stream.push({ type: 'snapshot', seq: 0, sessionId, available: true, turns: [turnOf(run)] });
      if (FINISHED.has(run.status)) stream.end();
      else run.watchers.push(stream);
      const items = (async function* () {
        for await (const value of stream.items) yield { type: 'value' as const, value };
      })();
      return ok({ items, stop: async () => ok(undefined) });
    },
    async waitForSession({ sessionId, signal }): Promise<TaubeResult<WaitedSession[]>> {
      calls.push({ op: 'waitForSession', sessionId });
      const run = store.runs.get(sessionId);
      if (run === undefined) return failure(TAUBE_ERROR.commandFailed);
      if (!FINISHED.has(run.status)) await untilEnd(run, signal);
      if (!FINISHED.has(run.status)) return failure(LAUNCHER_CLIENT_ERROR.aborted);
      return ok([recordOf(run)]);
    },
    async listSessions() {
      calls.push({ op: 'listSessions' });
      if (fake.options.listThrows === true) throw new Error('the list broke');
      if (refusesList(fake)) return failure(LAUNCHER_CLIENT_ERROR.unreachable);
      return ok([...store.runs.values()].map(recordOf));
    },
    async stopSession({ sessionId }) {
      calls.push({ op: 'stopSession', sessionId });
      const run = store.runs.get(sessionId);
      if (run === undefined || refusesStop(fake)) return failure(TAUBE_ERROR.commandFailed);
      store.end(run, 'interrupted');
      return ok({ sessionId, status: 'stopping' as const });
    },
  } satisfies Pick<ChatTaube, 'watchDeltas' | 'waitForSession' | 'stopSession' | 'listSessions'>;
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

  /** The answer of a run grows by `text`, as a `text` delta line. */
  function say(sessionId: string, text: string) {
    const run = store.get(sessionId);
    run.text += text;
    const line = { type: 'text' as const, seq: 1, turn: 1, index: 0, responseAppend: text };
    run.watchers.forEach((watcher) => watcher.push(line));
  }

  function finish(sessionId: string, status: SessionStatus = 'completed') {
    store.end(store.get(sessionId), status);
  }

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
    ...{ taube, runs: store.runs, run, calls: fake.calls, say, finish, disconnect, options },
    register,
  };
}

export type FakeTaube = ReturnType<typeof createFakeTaube>;
