import type { SessionStatus, TurnDelta } from '@losoft/taube/contract';
import { LAUNCHER_CLIENT_ERROR } from '@taube-bot/platform/launcher-client';
import { TAUBE_ERROR, type TaubeResult, type WaitedSession } from '@taube-bot/platform/taube';
import { ok } from '@taube-bot/shared/contracts';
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
  /** `sessions stop` fails. */
  stopFails?: boolean;
}

type Call = { op: string; sessionId?: string; requestId?: string; prompt?: string };

interface Fake {
  readonly store: FakeRuns;
  readonly calls: Call[];
  readonly options: FakeTaubeOptions;
}

const failure = (code: string) => ({ ok: false as const, code }) as never;
const QUEUED_FOLLOW_UP = {
  ok: false as const,
  code: TAUBE_ERROR.commandFailed,
  exitCode: 1,
  stderr: 'A queued follow-up cannot claim --request-id.',
};

function dispatchCalls({ store, calls, options }: Fake) {
  return {
    async dispatchNew({ requestId, prompt }) {
      calls.push({ op: 'dispatchNew', requestId, prompt });
      if (options.dispatchFailure !== undefined) return failure(options.dispatchFailure);
      return ok({ sessionId: store.register(requestId, prompt).id, status: 'registered' });
    },
    async dispatchFollowUp({ sessionId, requestId, prompt }) {
      calls.push({ op: 'dispatchFollowUp', sessionId, requestId, prompt });
      const source = store.runs.get(sessionId);
      if (source === undefined || !FINISHED.has(source.status)) return QUEUED_FOLLOW_UP;
      const run = store.register(requestId, prompt, sessionId);
      if (options.loadFails === true) {
        run.turnNumber = undefined;
        store.end(run, 'failed', 'load_unsupported');
      }
      return ok({ sessionId: run.id, status: 'registered', resumedFromSessionId: sessionId });
    },
  } satisfies Pick<ChatTaube, 'dispatchNew' | 'dispatchFollowUp'>;
}

function untilEnd(run: FakeRun, signal: AbortSignal | undefined) {
  return new Promise<void>((resolve) => {
    run.waiters.push(resolve);
    signal?.addEventListener('abort', () => resolve(), { once: true });
  });
}

function sessionCalls({ store, calls, options }: Fake) {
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
    async stopSession({ sessionId }) {
      calls.push({ op: 'stopSession', sessionId });
      const run = store.runs.get(sessionId);
      if (options.stopFails === true || run === undefined)
        return failure(TAUBE_ERROR.commandFailed);
      store.end(run, 'interrupted');
      return ok({ sessionId, status: 'stopping' as const });
    },
  } satisfies Pick<ChatTaube, 'watchDeltas' | 'waitForSession' | 'stopSession'>;
}

/**
 * Taube's CLI for the chat's tests, with its rules: a request ID names one job, a follow-up
 * with a request ID to a run that still runs is refused (a queued follow-up cannot claim
 * one), `sessions wait` returns only at the run's end, and a stream ends with its session.
 */
export function createFakeTaube(options: FakeTaubeOptions = {}) {
  const fake: Fake = { store: createFakeRuns(), calls: [], options };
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

  return { taube, runs: store.runs, run, calls: fake.calls, say, finish, options };
}

export type FakeTaube = ReturnType<typeof createFakeTaube>;
