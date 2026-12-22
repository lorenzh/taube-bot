import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { NextEntry } from '@taube-bot/runtime/contracts';
import type { ChatDependencies } from '../chat-dependencies';
import type { ActiveTurn } from './active-turns';
import { answerFields } from './answer-fields';
import type { TurnOutcome } from './attempt-run';
import { recordMessage } from './messages';
import { cancelGrace, stopsRun } from './stop-run';

/** The kind of the agent's next due entry, which the state machine needs at a turn's end. */
export function nextEntryOf(deps: ChatDependencies, agentId: AgentId): NextEntry {
  const now = deps.clock.now().toISOString();
  // Entries come in the order they fall due: the first one is due, or none is.
  const [first] = deps.queue.waitingPage(agentId, 1).entries;
  return first !== undefined && first.dueAt <= now ? first.kind : null;
}

/**
 * `done` when Taube reported the run's end or the user or the time limit stopped the turn,
 * before its dispatch as well as after; a failed or lost run, or none: `failed` (§2.3).
 */
export function closeEntry(deps: ChatDependencies, turn: ActiveTurn, outcome?: TurnOutcome) {
  const status = outcome?.end?.record?.status;
  const done = status === 'completed' || status === 'interrupted' || stopsRun(turn);
  const closed = done
    ? deps.queue.markDone(turn.entry.requestId)
    : deps.queue.markFailed(turn.entry.requestId);
  if (closed.ok) deps.newSessionRequests.remove(turn.entry.requestId);
  if (!closed.ok) {
    deps.logger.warn('closing a queue entry failed', { agentId: turn.agentId, code: closed.code });
  }
}

/**
 * Stores the answer, closes the queue entry and tells the state machine, all in one step, so
 * "Stopp" sees either a running turn or none (spec §9.4 steps 4 and 5). After an abort the
 * runtime already moved on; a deleted agent has no state machine any more.
 */
export function finishTurn(deps: ChatDependencies, turn: ActiveTurn, outcome: TurnOutcome): void {
  turn.settled = true;
  cancelGrace(turn);
  const fields = answerFields(turn, outcome);
  recordMessage(deps, turn, { role: 'agent', fields });
  closeEntry(deps, turn, outcome);
  const { agentId, entry } = turn;
  deps.publish('chat.turn', {
    agentId,
    requestId: entry.requestId,
    chatSessionId: outcome.chatSessionId,
    state: 'ended',
  });
  if (turn.abortReason === undefined && !turn.deleted) {
    if (fields.errorCode === CHAT_ERROR.loginExpired)
      deps.onAnswer?.(agentId, 'loginExpired', entry.requestId);
    else if (fields.status === 'complete')
      deps.onAnswer?.(
        agentId,
        fields.kind === 'routine' ? 'routineFinished' : 'finished',
        entry.requestId,
      );
    deps.runtime.dispatch(agentId, { type: 'turnEnded', nextEntry: nextEntryOf(deps, agentId) });
  }
}
