import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import type { ChatAgent, ChatDependencies } from '../chat-dependencies';
import type { ActiveTurn } from './active-turns';
import { attemptRun, type TurnOutcome } from './attempt-run';
import { closeEntry, finishTurn, nextEntryOf } from './finish-turn';
import { recordMessage, recordNotice, recordPrompt } from './messages';
import { cancelGrace } from './stop-run';
import { recoverSession, planSession } from './session-plan';

/**
 * Runs the turn in its session; when continuing fails (the adapter cannot load the session,
 * or the run before still runs), once more in a new session with handover and a notice
 * (spec §9.4). The retry needs a new request ID: Taube binds the first one to the follow-up.
 */
async function runInSession(
  deps: ChatDependencies,
  turn: ActiveTurn,
  agent: ChatAgent,
): Promise<TurnOutcome> {
  const plan = planSession(deps, agent, turn.entry);
  turn.chatSessionId = plan.chatSessionId;
  recordPrompt(deps, turn, plan.chatSessionId);
  const { requestId } = turn.entry;
  deps.publish('chat.turn', {
    agentId: agent.id,
    requestId,
    chatSessionId: plan.chatSessionId,
    state: 'running',
  });
  const first = await attemptRun(deps, { turn, agent, plan, taubeRequestId: requestId });
  if ('outcome' in first) return first.outcome;
  if (turn.abortReason !== undefined) return { chatSessionId: plan.chatSessionId };
  const fresh = recoverSession(deps, turn.entry, plan.chatSessionId);
  turn.chatSessionId = fresh.chatSessionId;
  recordNotice(deps, turn, CHAT_ERROR.continueFailed);
  const retry = await attemptRun(deps, {
    turn,
    agent,
    plan: fresh,
    taubeRequestId: deps.newRequestId(),
  });
  // A new session never reports a failed continue.
  return 'outcome' in retry ? retry.outcome : { chatSessionId: fresh.chatSessionId };
}

/** Stops the turn's run and its reader: nothing of a broken turn keeps running. */
function haltRun(deps: ChatDependencies, turn: ActiveTurn) {
  cancelGrace(turn);
  const sessionId = turn.session;
  if (sessionId !== undefined && !turn.stopping) {
    turn.stopping = true;
    void deps.taube.stopSession({ agentId: turn.agentId, sessionId }).then((stopped) => {
      if (!stopped.ok) {
        deps.logger.warn('stopping a failed turn failed', {
          agentId: turn.agentId,
          code: stopped.code,
        });
      }
    });
  }
  turn.halt.abort();
}

/** The broken turn in the chat: a failed answer and the end of the turn (spec §9.4). */
function showFailure(deps: ChatDependencies, turn: ActiveTurn) {
  const chatSessionId = turn.chatSessionId;
  if (chatSessionId === undefined) return;
  const fields = {
    chatSessionId,
    kind: turn.entry.feedbackSession?.startsWith('routine:') ? 'routine' : turn.entry.kind,
    text: '',
    status: 'failed' as const,
    abortReason: null,
    errorCode: CHAT_ERROR.turnFailed,
    taubeSessionId: turn.session ?? null,
    turnNumber: null,
  };
  recordMessage(deps, turn, { role: 'agent', fields });
  const { agentId, requestId } = turn.entry;
  deps.publish('chat.turn', { agentId, requestId, chatSessionId, state: 'ended' });
}

/**
 * A turn that broke on an unexpected error still ends: its run is stopped, the chat shows a
 * failed answer, its entry closes and the state machine goes on, so the agent is not stuck
 * in `working`.
 */
export function failTurn(deps: ChatDependencies, turn: ActiveTurn, error: unknown) {
  turn.settled = true;
  deps.logger.error('a turn failed', { agentId: turn.agentId, cause: String(error) });
  haltRun(deps, turn);
  showFailure(deps, turn);
  closeEntry(deps, turn);
  if (turn.abortReason === undefined && !turn.deleted) {
    const nextEntry = nextEntryOf(deps, turn.agentId);
    deps.runtime.dispatch(turn.agentId, { type: 'turnEnded', nextEntry });
  }
}

/** One turn of the main agent from its claim to its stored answer (spec §9.4). */
export async function runTurn(
  deps: ChatDependencies,
  turn: ActiveTurn,
  agent: ChatAgent,
): Promise<void> {
  try {
    finishTurn(deps, turn, await runInSession(deps, turn, agent));
  } catch (error) {
    failTurn(deps, turn, error);
  }
}
