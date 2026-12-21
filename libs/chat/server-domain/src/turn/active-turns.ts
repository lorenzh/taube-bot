import type { QueueEntry } from '@taube-bot/queue/contracts';
import type { TurnAbortReason } from '@taube-bot/runtime/contracts';
import type { Timer } from '@taube-bot/platform/server-kit';
import type { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';

/** The turn of an agent that runs now, from its claim until its message is stored. */
export interface ActiveTurn {
  readonly agentId: AgentId;
  readonly entry: QueueEntry;
  /**
   * Set once the runtime aborted the turn (spec §2.1). The turn then never sends `turnEnded`:
   * `turnAborted` or the container's failure moved the state machine already.
   */
  abortReason: TurnAbortReason | undefined;
  /** Aborted when nothing more comes: the container is gone, or the stop grace passed. */
  readonly halt: AbortController;
  /** The chat session the turn runs in, once planned. */
  chatSessionId: number | undefined;
  /** The Taube run of the turn once dispatched; "Stopp" stops it. */
  session: TaubeSessionId | undefined;
  /** A dispatch is under way: a run may exist that the turn does not know yet. */
  dispatching: boolean;
  /** Halts the turn when Taube does not end the stopped run within the grace time. */
  graceTimer: Timer | undefined;
  /** `taube sessions stop` was sent for the run; it is sent once. */
  stopping: boolean;
  /** Set when the end is decided; from then on "Stopp" no longer applies. */
  settled: boolean;
  /** Set when the agent was deleted: the turn tells the runtime nothing. */
  deleted: boolean;
}

/**
 * The running turn per agent and a chain of tasks per agent: the next turn is claimed only
 * after the last one stored its end, so its queue entry is no longer `sent` (spec §2.3).
 */
export interface TurnRegistry {
  active(agentId: AgentId): ActiveTurn | undefined;
  begin(entry: QueueEntry): ActiveTurn;
  end(turn: ActiveTurn): void;
  /** Runs the task after every task scheduled before it for the agent has settled. */
  schedule(agentId: AgentId, task: () => Promise<void>): Promise<void>;
  list(): ActiveTurn[];
}

export function createTurnRegistry(onTaskFailure: (agentId: AgentId, error: unknown) => void) {
  const turns = new Map<AgentId, ActiveTurn>();
  const chains = new Map<AgentId, Promise<void>>();
  const registry: TurnRegistry = {
    active: (agentId) => turns.get(agentId),
    begin(entry) {
      const turn: ActiveTurn = {
        agentId: entry.agentId,
        entry,
        abortReason: undefined,
        halt: new AbortController(),
        chatSessionId: undefined,
        session: undefined,
        dispatching: false,
        graceTimer: undefined,
        stopping: false,
        settled: false,
        deleted: false,
      };
      turns.set(entry.agentId, turn);
      return turn;
    },
    end(turn) {
      if (turns.get(turn.agentId) === turn) turns.delete(turn.agentId);
    },
    schedule(agentId, task) {
      const previous = chains.get(agentId) ?? Promise.resolve();
      const next = previous.then(task).catch((error: unknown) => onTaskFailure(agentId, error));
      chains.set(agentId, next);
      void next.then(() => {
        if (chains.get(agentId) === next) chains.delete(agentId);
      });
      return next;
    },
    list: () => [...turns.values()],
  };
  return registry;
}
