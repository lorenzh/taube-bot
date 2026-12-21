import type { AgentId } from '@taube-bot/shared/contracts';
import type { ChatDependencies } from '../chat-dependencies';
import { TURN_TIME_LIMIT_MS } from '../chat.constants';
import type { ActiveTurn, TurnRegistry } from './active-turns';
import { runTurn } from './run-turn';

export interface TurnControl {
  readonly deps: ChatDependencies;
  readonly turns: TurnRegistry;
  /** Agents whose delete began: no message is taken and no turn runs for them. */
  readonly deleting: Set<AgentId>;
  /** "Stopp" of the user or the time limit (spec §2.1); false when no turn runs. */
  requestAbort(agentId: AgentId, reason: 'user' | 'time-limit'): boolean;
}

const hasSentEntry = (deps: ChatDependencies, agentId: AgentId) =>
  deps.queue.listSent().some((entry) => entry.agentId === agentId);

async function run(control: TurnControl, turn: ActiveTurn) {
  const { deps, turns } = control;
  const limit = deps.clock.setTimer(() => {
    if (turns.active(turn.agentId) === turn) control.requestAbort(turn.agentId, 'time-limit');
  }, TURN_TIME_LIMIT_MS);
  try {
    const agent = deps.findAgent(turn.agentId);
    if (agent === undefined) {
      deps.queue.markFailed(turn.entry.requestId);
      return;
    }
    await runTurn(deps, turn, agent);
  } finally {
    limit.cancel();
    turns.end(turn);
  }
}

/**
 * The runtime's `runNextTurn` (spec §9.4 step 1): claims the agent's next due entry and runs
 * it. With nothing to claim, such as a message discarded meanwhile, the state machine hears
 * that no turn runs; while an entry is `sent` without a turn here (after a restart) the
 * restart reconcile owns it.
 */
export async function runNext(control: TurnControl, agentId: AgentId): Promise<void> {
  const { deps, turns } = control;
  // Checked here, not when the effect arrives: a turn scheduled before the delete began
  // still waits in the agent's chain and must not claim an entry now.
  if (control.deleting.has(agentId)) return;
  const entry = deps.queue.claimNext(agentId, { containerRunning: true });
  if (entry === undefined) {
    if (!hasSentEntry(deps, agentId)) {
      deps.runtime.dispatch(agentId, { type: 'turnEnded', nextEntry: null });
    }
    return;
  }
  deps.publish('chat.entry', { agentId, requestId: entry.requestId, status: 'sent' });
  await run(control, turns.begin(entry));
}
