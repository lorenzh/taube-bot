import type { AgentId } from '@taube-bot/shared/contracts';
import type { NextEntry } from '@taube-bot/runtime/contracts';
import type { ChatDependencies } from '../chat-dependencies';
import type { ActiveTurn } from './active-turns';
import { answerFields } from './answer-fields';
import type { TurnOutcome } from './attempt-run';
import { recordMessage } from './messages';

/** The kind of the agent's next due entry, which the state machine needs at a turn's end. */
export function nextEntryOf(deps: ChatDependencies, agentId: AgentId): NextEntry {
  const now = deps.clock.now().toISOString();
  return deps.queue.listWaiting(agentId).find(({ dueAt }) => dueAt <= now)?.kind ?? null;
}

/** Taube reported the run's end: `done`; a failed or lost run, or none: `failed` (§2.3). */
function closeEntry(deps: ChatDependencies, turn: ActiveTurn, outcome: TurnOutcome) {
  const status = outcome.end?.record?.status;
  const closed =
    status === 'completed' || status === 'interrupted'
      ? deps.queue.markDone(turn.entry.requestId)
      : deps.queue.markFailed(turn.entry.requestId);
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
  recordMessage(deps, turn, { role: 'agent', fields: answerFields(turn, outcome) });
  closeEntry(deps, turn, outcome);
  const { agentId, entry } = turn;
  deps.publish('chat.turn', {
    agentId,
    requestId: entry.requestId,
    chatSessionId: outcome.chatSessionId,
    state: 'ended',
  });
  if (turn.abortReason === undefined && !turn.deleted) {
    deps.runtime.dispatch(agentId, { type: 'turnEnded', nextEntry: nextEntryOf(deps, agentId) });
  }
}
