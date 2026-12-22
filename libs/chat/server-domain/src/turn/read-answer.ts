import { trackActivity } from './live-activity';
import type { TaubeSessionId } from '@taube-bot/shared/contracts';
import type { ChatDependencies } from '../chat-dependencies';
import { STREAM_RESTARTS } from '../chat.constants';
import type { ActiveTurn } from './active-turns';
import { applyDelta, emptyAnswer, type AnswerState } from './answer-state';
import { publishChange } from './publish-text';

export interface AnswerReader {
  readonly state: AnswerState;
  /** Settles when the stream ended or `signal` aborted it. */
  readonly done: Promise<void>;
}

type ReadEnd = 'ended' | 'restart';

/** Reads one stream until it ends; `restart` when a line broke it (Taube says to reopen). */
async function readOnce(
  deps: ChatDependencies,
  call: { turn: ActiveTurn; sessionId: TaubeSessionId; signal: AbortSignal },
  state: AnswerState,
): Promise<ReadEnd> {
  const { turn, sessionId, signal } = call;
  const opened = await deps.taube.watchDeltas({ agentId: turn.agentId, sessionId }, signal);
  if (!opened.ok) return 'ended';
  const target = { agentId: turn.agentId, requestId: turn.entry.requestId };
  for await (const item of opened.value.items) {
    if (signal.aborted) break;
    if (item.type === 'invalid') return 'restart';
    if (item.type !== 'value') continue;
    const change = applyDelta(state, item.value);
    if (change !== undefined) publishChange(deps.publish, target, change);
  }
  return 'ended';
}

/**
 * Reads `sessions turns --watch --deltas` of the run and sends the live answer to the app
 * (spec §9.4 step 3). A broken stream is reopened; it starts again with a full snapshot.
 */
export function readAnswer(
  deps: ChatDependencies,
  call: { turn: ActiveTurn; sessionId: TaubeSessionId; signal: AbortSignal },
): AnswerReader {
  const state = emptyAnswer();
  const run = async () => {
    for (let opened = 0; opened <= STREAM_RESTARTS && !call.signal.aborted; opened += 1) {
      const end = await readOnce(deps, call, state).catch((error: unknown) => {
        deps.logger.warn('reading the answer failed', {
          agentId: call.turn.agentId,
          cause: String(error),
        });
        return 'ended' as const;
      });
      if (end === 'ended') return;
    }
  };
  const release = trackActivity(call.turn.agentId, {
    requestId: call.turn.entry.requestId,
    recent: state.recent,
  });
  return { state, done: run().finally(release) };
}
