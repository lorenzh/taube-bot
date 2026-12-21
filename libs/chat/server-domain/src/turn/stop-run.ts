import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import type { TurnAbortReason } from '@taube-bot/runtime/contracts';
import type { TaubeSessionId } from '@taube-bot/shared/contracts';
import type { ChatDependencies } from '../chat-dependencies';
import { STOP_GRACE_MS } from '../chat.constants';
import type { ActiveTurn } from './active-turns';
import { recordNotice } from './messages';

/** Reasons whose runs are stopped with `taube sessions stop`; the others lost their container. */
const STOPPED_BY_SERVER = new Set<TurnAbortReason>(['user', 'time-limit']);

/** Whether the turn was aborted with a reason that stops its run. */
export const stopsRun = (turn: ActiveTurn) =>
  turn.abortReason !== undefined && STOPPED_BY_SERVER.has(turn.abortReason);

/** `taube sessions stop`, tried a second time when Taube refuses the first. */
async function stopTwice(deps: ChatDependencies, turn: ActiveTurn, sessionId: TaubeSessionId) {
  const call = { agentId: turn.agentId, sessionId };
  const first = await deps.taube.stopSession(call);
  if (first.ok) return true;
  deps.logger.warn('stopping a turn failed; trying again', {
    agentId: turn.agentId,
    code: first.code,
  });
  const second = await deps.taube.stopSession(call);
  if (second.ok) return true;
  deps.logger.warn('stopping a turn failed', { agentId: turn.agentId, code: second.code });
  return false;
}

/**
 * `taube sessions stop` for the turn's run; Taube gets `STOP_GRACE_MS` to end it (spec §2.3
 * "Stopp"). When Taube refuses twice, a notice says so and the turn ends without waiting.
 */
export function stopRun(deps: ChatDependencies, turn: ActiveTurn): void {
  const sessionId = turn.session;
  if (sessionId === undefined || turn.stopping) return;
  turn.stopping = true;
  turn.graceTimer = deps.clock.setTimer(() => turn.halt.abort(), STOP_GRACE_MS);
  void stopTwice(deps, turn, sessionId).then((stopped) => {
    if (stopped || turn.settled) return;
    recordNotice(deps, turn, CHAT_ERROR.stopFailed);
    turn.halt.abort();
  });
}

/** The turn ended: the grace timer of a stop has nothing left to halt. */
export function cancelGrace(turn: ActiveTurn): void {
  turn.graceTimer?.cancel();
  turn.graceTimer = undefined;
}

/**
 * Aborts the running turn for the runtime's reason (spec §2.1). After "Stopp" or the time
 * limit the run is stopped and its end still read; after a container failure nothing more
 * comes, so the turn ends at once with the text received so far. Before a dispatch there is
 * no run: the turn halts at once, also in the wait for the previous run.
 */
export function abortTurn(deps: ChatDependencies, turn: ActiveTurn, reason: TurnAbortReason) {
  if (turn.settled) return;
  turn.abortReason ??= reason;
  const runUnknown = turn.session === undefined && !turn.dispatching;
  if (!STOPPED_BY_SERVER.has(reason) || runUnknown) {
    turn.halt.abort();
    return;
  }
  // While the dispatch runs there is no run ID yet; the turn stops the run once it has one.
  stopRun(deps, turn);
}
