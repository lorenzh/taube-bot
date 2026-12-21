import type { TurnAbortReason } from '@taube-bot/runtime/contracts';
import type { ChatDependencies } from '../chat-dependencies';
import { STOP_GRACE_MS } from '../chat.constants';
import type { ActiveTurn } from './active-turns';

/** Reasons whose runs are stopped with `taube sessions stop`; the others lost their container. */
const STOPPED_BY_SERVER = new Set<TurnAbortReason>(['user', 'time-limit']);

/** Whether the turn was aborted with a reason that stops its run. */
export const stopsRun = (turn: ActiveTurn) =>
  turn.abortReason !== undefined && STOPPED_BY_SERVER.has(turn.abortReason);

/**
 * `taube sessions stop` for the turn's run. A stop Taube refuses halts the turn at once; else
 * Taube gets `STOP_GRACE_MS` to end it (spec §2.3 "Stopp").
 */
export function stopRun(deps: ChatDependencies, turn: ActiveTurn): void {
  const sessionId = turn.session;
  if (sessionId === undefined || turn.stopping) return;
  turn.stopping = true;
  deps.clock.setTimer(() => turn.halt.abort(), STOP_GRACE_MS);
  void deps.taube.stopSession({ agentId: turn.agentId, sessionId }).then((stopped) => {
    if (stopped.ok) return;
    deps.logger.warn('stopping a turn failed', { agentId: turn.agentId, code: stopped.code });
    turn.halt.abort();
  });
}

/**
 * Aborts the running turn for the runtime's reason (spec §2.1). After "Stopp" or the time
 * limit the run is stopped and its end still read; after a container failure nothing more
 * comes, so the turn ends at once with the text received so far.
 */
export function abortTurn(deps: ChatDependencies, turn: ActiveTurn, reason: TurnAbortReason) {
  if (turn.settled) return;
  turn.abortReason ??= reason;
  if (!STOPPED_BY_SERVER.has(reason)) {
    turn.halt.abort();
    return;
  }
  // Before the dispatch returned there is no run yet; the turn stops it once it has one.
  stopRun(deps, turn);
}
