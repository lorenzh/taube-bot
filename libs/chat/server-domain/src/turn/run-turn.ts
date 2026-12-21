import type { ChatAgent, ChatDependencies } from '../chat-dependencies';
import type { ActiveTurn } from './active-turns';
import { attemptRun, type TurnOutcome } from './attempt-run';
import { finishTurn, nextEntryOf } from './finish-turn';
import { recordContinueFailed, recordPrompt } from './messages';
import { openNewSession, planSession } from './session-plan';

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
  const fresh = openNewSession(deps, agent, turn.entry);
  recordContinueFailed(deps, turn, fresh.chatSessionId);
  const retry = await attemptRun(deps, {
    turn,
    agent,
    plan: fresh,
    taubeRequestId: deps.newRequestId(),
  });
  // A new session never reports a failed continue.
  return 'outcome' in retry ? retry.outcome : { chatSessionId: fresh.chatSessionId };
}

/**
 * A turn that broke on an unexpected error still ends: its entry fails and the state machine
 * goes on, so the agent is not stuck in `working`.
 */
function failTurn(deps: ChatDependencies, turn: ActiveTurn, error: unknown) {
  turn.settled = true;
  deps.logger.error('a turn failed', { agentId: turn.agentId, cause: String(error) });
  deps.queue.markFailed(turn.entry.requestId);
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
