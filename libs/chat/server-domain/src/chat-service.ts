import { sessionHistory, type SessionHistory } from './session-history';
import { systemLine } from './turn/messages';
import {
  CHAT_ERROR,
  type ChatMessage,
  type ChatMessageId,
  type ChatPage,
  type ChatPageQuery,
  type ChatState,
  type SendMessageInput,
  type WaitingEntry,
} from '@taube-bot/chat/contracts';
import type { ChatRunRow } from '@taube-bot/chat/server-data';
import type { ContainerEffect, ContainerStatus } from '@taube-bot/runtime/contracts';
import {
  err,
  ok,
  TaubeSessionId,
  type AgentId,
  type RequestId,
  type Result,
} from '@taube-bot/shared/contracts';
import type { ChatAgent, ChatDependencies } from './chat-dependencies';
import { chatPage } from './chat-page';
import { checkedPublish } from './checked-publish';
import { reconcileSent } from './chat-reconcile';
import { chatState } from './chat-state';
import { toChatContainer } from './container-view';
import { discardEntry, sendMessage, type DiscardError, type SendError } from './send-message';
import { timelineMessage } from './to-chat-message';
import { createTurnRegistry } from './turn/active-turns';
import { nextEntryOf } from './turn/finish-turn';
import { runNext, type TurnControl } from './turn/run-next';
import { abortTurn } from './turn/stop-run';

/** Effects of the container control that belong to the chat (spec §2.1). */
export type ChatEffect = Extract<ContainerEffect, { type: 'runNextTurn' | 'abortRunningTurn' }>;

type AgentNotFound = typeof CHAT_ERROR.agentNotFound;

export interface ChatService extends SessionHistory {
  systemLine(agent: AgentId, text: string): void;
  /** Queues a message; `mode: 'new'` starts a fresh session (spec §9.4). */
  send(agentId: AgentId, input: SendMessageInput): Result<WaitingEntry, SendError>;
  /** The user discards a waiting message (spec §2.3). */
  discard(agentId: AgentId, requestId: RequestId): Result<undefined, DiscardError>;
  /** "Stopp": aborts the running turn; waiting messages stay (spec §2.3). */
  stop(agentId: AgentId): Result<undefined, typeof CHAT_ERROR.noTurnRunning>;
  /** "Neue Session" and "Neu beginnen": the next turn starts a new session (spec §9.4). */
  startNewSession(agentId: AgentId): Result<undefined, AgentNotFound>;
  /** "Erneut versuchen" at a container in `error`: the container starts again (spec §2.1). */
  retry(agentId: AgentId): Result<undefined, AgentNotFound | typeof CHAT_ERROR.agentDeleting>;
  /** History, also of a deleted agent: its chat stays readable (spec §9.1). */
  page(agentId: AgentId, query: ChatPageQuery): ChatPage;
  message(agentId: AgentId, id: number): Result<ChatMessage, typeof CHAT_ERROR.messageNotFound>;
  state(agentId: AgentId): Result<ChatState, AgentNotFound>;
  /** The container control reports a changed status; the app shows it live (spec §11.1). */
  onContainerStatus(agentId: AgentId, status: ContainerStatus): void;
  /** For the port `onEffect` of the container control: `runNextTurn`, `abortRunningTurn`. */
  onRuntimeEffect(agentId: AgentId, effect: ChatEffect): void;
  /**
   * Runs of a queue entry, oldest first, for the restart reconcile (spec §2.4): each names
   * Taube's request ID, which finds a run whose receipt never arrived.
   */
  routineRoot(id: number): RequestId | null;
  routineAnswer(request: RequestId): { text: string; ok: boolean };
  latestChain(agent: AgentId, parent: string | null): number | null;
  runsOfEntry(requestId: RequestId): ChatRunRow[];
  /**
   * The restart reconcile of the chat (spec §2.4 step 3): once `containers` settled (the
   * container control's reconcile), every `sent` entry gets its turn back: a run Taube has is
   * followed and its answer stored once, a run whose container is gone shows "abgebrochen".
   * Until then no new turn is claimed. Call it once, right after the server built the chat.
   */
  reconcile(containers: Promise<void>): Promise<void>;
  /**
   * Hook for the agents domain's `onDelete`, registered first: from now on the chat takes no
   * message of the agent and runs no turn, so no container starts while the control removes
   * it; the running turn is aborted and the sessions close. The mark stays: an agent ID is
   * never given out again, and after a failed delete the user retries it.
   */
  readonly onAgentDeleted: (agentId: AgentId) => void;
}

function requestAbort(control: TurnControl, agentId: AgentId, reason: 'user' | 'time-limit') {
  const { deps, turns } = control;
  const turn = turns.active(agentId);
  if (turn === undefined || turn.settled || turn.abortReason !== undefined) return false;
  turn.abortReason = reason;
  const nextEntry = nextEntryOf(deps, agentId);
  deps.runtime.dispatch(agentId, { type: 'turnAborted', reason, nextEntry });
  abortTurn(deps, turn, reason);
  return true;
}

function onEffect(control: TurnControl, agentId: AgentId, effect: ChatEffect) {
  if (effect.type === 'runNextTurn') {
    void control.turns.schedule(agentId, async () => {
      await control.reconciled.promise;
      await runNext(control, agentId);
    });
    return;
  }
  const turn = control.turns.active(agentId);
  if (turn !== undefined) abortTurn(control.deps, turn, effect.reason);
}

function onAgentDeleted({ deps, turns, deleting }: TurnControl, agentId: AgentId) {
  deleting.add(agentId);
  deps.context?.cancel(agentId);
  const turn = turns.active(agentId);
  if (turn !== undefined) {
    turn.deleted = true;
    abortTurn(deps, turn, 'container-exited');
  }
  deps.sessions.closeSessions(agentId, deps.clock.now().toISOString());
  deps.newSessionRequests.removeOfAgent(agentId);
}

function withAgent<Value>(
  deps: ChatDependencies,
  agentId: AgentId,
  use: (agent: ChatAgent) => Value,
) {
  const agent = deps.findAgent(agentId);
  return agent === undefined ? err(CHAT_ERROR.agentNotFound) : ok(use(agent));
}

function chatMessage(deps: ChatDependencies, agentId: AgentId, id: ChatMessageId) {
  const row = deps.messages.find(agentId, id);
  return row === undefined ? err(CHAT_ERROR.messageNotFound) : ok(timelineMessage(deps, row));
}

/** Runs an action for an agent that exists; the action has no result. */
function agentAction(deps: ChatDependencies, agentId: AgentId, act: () => void) {
  if (deps.findAgent(agentId) === undefined) return err(CHAT_ERROR.agentNotFound);
  act();
  return ok(undefined);
}

/** "Neue Session": the agent's open sessions close; the next turn starts a new one. */
function closeSessions(deps: ChatDependencies, agentId: AgentId): undefined {
  deps.sessions.closeSessions(agentId, deps.clock.now().toISOString());
  deps.context?.expedite(agentId);
  return undefined;
}

/**
 * Recovers the `sent` entries once the container reconcile settled, also when it failed: a
 * failure is logged, and the entries are recovered all the same, so none stays `sent`.
 */
function reconcile(control: TurnControl, containers: Promise<void>): Promise<void> {
  const { logger } = control.deps;
  control.reconciled.promise = containers
    .catch((error: unknown) =>
      logger.error('the container reconcile failed', { cause: String(error) }),
    )
    .then(() => reconcileSent(control))
    .catch((error: unknown) => logger.error('the chat reconcile failed', { cause: String(error) }));
  return control.reconciled.promise;
}

function turnControl(ports: ChatDependencies) {
  const deps = { ...ports, publish: checkedPublish(ports.publish, ports.logger) };
  const turns = createTurnRegistry((agentId, error) =>
    deps.logger.error('a chat task failed', { agentId, cause: String(error) }),
  );
  const control: TurnControl = {
    deps,
    turns,
    deleting: new Set(),
    requestAbort: (agentId, reason) => requestAbort(control, agentId, reason),
    reconciled: { promise: Promise.resolve() },
  };
  return control;
}

export function createChatService(ports: ChatDependencies): ChatService {
  const control = turnControl(ports);
  const { deps, turns } = control;
  return {
    systemLine: (agent, text) => systemLine(deps, agent, text),
    send: (agentId, input) =>
      control.deleting.has(agentId)
        ? err(CHAT_ERROR.agentDeleting)
        : sendMessage(deps, agentId, input),
    discard: (agentId, requestId) => discardEntry(deps, agentId, requestId),
    stop: (agentId) =>
      requestAbort(control, agentId, 'user') ? ok(undefined) : err(CHAT_ERROR.noTurnRunning),
    startNewSession: (agentId) => agentAction(deps, agentId, () => closeSessions(deps, agentId)),
    // A start while the agent is deleted would race the removal of its container.
    retry: (agentId) =>
      control.deleting.has(agentId)
        ? err(CHAT_ERROR.agentDeleting)
        : agentAction(deps, agentId, () =>
            deps.runtime.dispatch(agentId, { type: 'retryRequested' }),
          ),
    onContainerStatus: (agentId, status) => {
      if (status.state === 'stopped') deps.context?.expedite(agentId);
      deps.publish('chat.container', { agentId, container: toChatContainer(status) });
    },
    page: (agentId, query) => chatPage(deps, agentId, query),
    message: (agentId, id) => chatMessage(deps, agentId, id),
    state: (agentId) => withAgent(deps, agentId, (agent) => chatState(deps, turns, agent)),
    onRuntimeEffect: (agentId, effect) => onEffect(control, agentId, effect),
    ...routineMethods(deps),
    ...sessionHistory(deps),
    latestChain: (agent, parent) => resolveChain(deps, agent, parent),
    runsOfEntry: (requestId) => deps.sessions.runsOfEntry(requestId),
    reconcile: (containers) => reconcile(control, containers),
    onAgentDeleted: (agentId) => onAgentDeleted(control, agentId),
  };
}

function resolveChain(deps: ChatDependencies, agent: AgentId, parent: string | null) {
  const original = parent ? deps.sessions.chainOf(agent, TaubeSessionId.parse(parent)) : undefined;
  return original ?? deps.sessions.latestSession(agent)?.id ?? null;
}

function routineMethods(
  deps: ChatDependencies,
): Pick<ChatService, 'routineRoot' | 'routineAnswer'> {
  return {
    routineRoot: deps.sessions.routineRoot,
    routineAnswer(request) {
      const row = deps.messages.findOfRequest(request, 'agent');
      return { text: row?.text.slice(0, 2000) ?? '', ok: row?.status === 'complete' };
    },
  };
}
