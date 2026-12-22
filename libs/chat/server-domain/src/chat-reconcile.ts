import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import type { ChatRunRow } from '@taube-bot/chat/server-data';
import type { QueueEntry } from '@taube-bot/queue/contracts';
import { TaubeSessionId, type AgentId, type RequestId } from '@taube-bot/shared/contracts';
import type { ChatDependencies } from './chat-dependencies';
import { REQUEST_LOOKUP } from './chat.constants';
import type { ActiveTurn } from './turn/active-turns';
import type { TurnOutcome } from './turn/attempt-run';
import { finishTurn } from './turn/finish-turn';
import { followRun } from './turn/follow-run';
import { guardTurn, runClaimed, type TurnControl } from './turn/run-next';
import { failTurn } from './turn/run-turn';
import { sleep } from './turn/sleep';

const isRunning = (deps: ChatDependencies, agentId: AgentId) => {
  const { state } = deps.runtime.status(agentId);
  return state === 'ready' || state === 'working';
};

/**
 * The Taube session a request ID registered, from `sessions list` of the main agent's
 * dispatcher (spec §2.4 step 2). A dispatch the old process sent may register only now, so
 * a request that is not listed, or a list that fails, is asked again for about 30 s.
 * `undefined` after that: the state of the run cannot be confirmed.
 */
async function sessionOfRequest(
  deps: ChatDependencies,
  agentId: AgentId,
  taubeRequestId: RequestId,
): Promise<TaubeSessionId | undefined> {
  const never = new AbortController().signal;
  for (let attempt = 1; attempt <= REQUEST_LOOKUP.attempts; attempt += 1) {
    const listed = await deps.taube.listSessions({ agentId });
    const record = listed.ok
      ? listed.value.find(({ requestId }) => requestId === taubeRequestId)
      : undefined;
    const id = TaubeSessionId.safeParse(record?.id);
    if (id.success) return id.data;
    if (!listed.ok)
      deps.logger.warn('listing runs after the restart failed', { agentId, code: listed.code });
    if (attempt < REQUEST_LOOKUP.attempts) await sleep(deps.clock, REQUEST_LOOKUP.delayMs, never);
  }
  return undefined;
}

/** The chat session the entry's messages belong to, if its prompt was stored. */
function chatSessionOf(deps: ChatDependencies, entry: QueueEntry, run: ChatRunRow | undefined) {
  const target = deps.newSessionRequests.target(entry.requestId);
  return (
    run?.chatSessionId ??
    deps.messages.findOfRequest(entry.requestId, 'user')?.chatSessionId ??
    (target === undefined ? deps.sessions.latestSession(entry.agentId)?.id : (target ?? undefined))
  );
}

interface Closing {
  readonly run: ChatRunRow | undefined;
  readonly outcome: Omit<TurnOutcome, 'chatSessionId'>;
}

/** Ends the recovered turn with `outcome`; without a chat session only the entry closes. */
function close(deps: ChatDependencies, turn: ActiveTurn, { run, outcome }: Closing) {
  const chatSessionId = chatSessionOf(deps, turn.entry, run);
  if (chatSessionId === undefined) {
    deps.queue.markFailed(turn.entry.requestId);
    deps.newSessionRequests.remove(turn.entry.requestId);
    const { agentId, requestId } = turn.entry;
    deps.publish('chat.entry', { agentId, requestId, status: 'failed' });
    return;
  }
  turn.chatSessionId = chatSessionId;
  finishTurn(deps, turn, { ...outcome, chatSessionId });
}

/** Follows a run that Taube registered to its end and stores the answer once (§2.4 step 3). */
async function follow(control: TurnControl, turn: ActiveTurn, run: ChatRunRow) {
  const { deps } = control;
  const sessionId = turn.session;
  if (sessionId === undefined) return;
  try {
    const end = await followRun(deps, turn, sessionId);
    if (end.record !== undefined) deps.sessions.markRunEnded(run.taubeRequestId);
    finishTurn(deps, turn, { chatSessionId: run.chatSessionId, sessionId, end });
  } catch (error) {
    failTurn(deps, turn, error);
  }
}

type Recovery =
  /** The container is gone, and the run with it: "abgebrochen" (spec §2.1). */
  | { readonly kind: 'lost'; readonly run: ChatRunRow | undefined }
  /** No run was recorded, so nothing reached Taube: the turn runs as if just claimed. */
  | { readonly kind: 'unsent' }
  /** Taube's run is known: follow it. */
  | { readonly kind: 'follow'; readonly run: ChatRunRow; readonly sessionId: TaubeSessionId }
  /** Taube does not list the request, or could not be asked: nothing is sent again. */
  | { readonly kind: 'uncertain'; readonly run: ChatRunRow };

async function recoveryOf(deps: ChatDependencies, entry: QueueEntry): Promise<Recovery> {
  const run = deps.sessions.runsOfEntry(entry.requestId).at(-1);
  if (!isRunning(deps, entry.agentId)) return { kind: 'lost', run };
  if (run === undefined) return { kind: 'unsent' };
  const sessionId =
    run.taubeSessionId ?? (await sessionOfRequest(deps, entry.agentId, run.taubeRequestId));
  if (sessionId === undefined) return { kind: 'uncertain', run };
  if (run.taubeSessionId === null) deps.sessions.attachRun(run.taubeRequestId, sessionId);
  if (entry.taubeSessionId === null) deps.queue.attachSession(entry.requestId, sessionId);
  return { kind: 'follow', run, sessionId };
}

/** How a turn without a run to follow ends: "abgebrochen", or failed as uncertain. */
function closingOf(turn: ActiveTurn, recovery: Extract<Recovery, { kind: 'lost' | 'uncertain' }>) {
  const { run } = recovery;
  if (recovery.kind === 'uncertain') {
    return { run, outcome: { errorCode: CHAT_ERROR.dispatchUncertain } };
  }
  turn.abortReason = 'container-exited';
  const sessionId = run?.taubeSessionId ?? undefined;
  return { run, outcome: sessionId === undefined ? {} : { sessionId } };
}

/** Carries out a recovery as a turn of the agent, in its chain of tasks. */
function recover(control: TurnControl, entry: QueueEntry, recovery: Recovery): Promise<void> {
  const { deps, turns } = control;
  if (recovery.kind === 'unsent') return runClaimed(control, turns.begin(entry));
  const turn = turns.begin(entry);
  if (recovery.kind !== 'follow') {
    close(deps, turn, closingOf(turn, recovery));
    turns.end(turn);
    return Promise.resolve();
  }
  turn.session = recovery.sessionId;
  turn.chatSessionId = recovery.run.chatSessionId;
  const startedAt = new Date(recovery.run.createdAt);
  return guardTurn(control, turn, () => follow(control, turn, recovery.run), startedAt);
}

/**
 * A recovery that broke on an unexpected error still ends the turn: the entry closes as
 * failed, the chat shows the failure, and the state machine goes on, so nothing stays `sent`.
 */
function failRecovery(control: TurnControl, entry: QueueEntry, error: unknown) {
  const { deps, turns } = control;
  const active = turns.active(entry.agentId);
  const turn = active?.entry.requestId === entry.requestId ? active : turns.begin(entry);
  const run = deps.sessions.runsOfEntry(entry.requestId).at(-1);
  turn.chatSessionId ??= chatSessionOf(deps, entry, run);
  if (!turn.settled) failTurn(deps, turn, error);
  turns.end(turn);
}

/** Finds the entry's run and gives the turn back, in the agent's chain of tasks. */
async function recoverEntry(control: TurnControl, entry: QueueEntry): Promise<void> {
  try {
    await recover(control, entry, await recoveryOf(control.deps, entry));
  } catch (error) {
    failRecovery(control, entry, error);
  }
}

/**
 * The chat's part of the restart reconcile (spec §2.4 step 3): every `sent` entry gets its
 * turn back. It never sends a follow-up to a run whose state is unknown: a run is only read
 * (`sessions list`, `turns --watch`, `wait`), and a turn runs anew only when no run was ever
 * recorded for it. Each entry is recovered in its agent's chain of tasks, so a run that is
 * looked for does not hold up other agents.
 */
export function reconcileSent(control: TurnControl): void {
  const { deps, turns } = control;
  for (const entry of deps.queue.listSent()) {
    void turns.schedule(entry.agentId, () => recoverEntry(control, entry));
  }
}
