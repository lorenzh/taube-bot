import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import type { ChatRunRow } from '@taube-bot/chat/server-data';
import type { QueueEntry } from '@taube-bot/queue/contracts';
import { TaubeSessionId, type AgentId, type RequestId } from '@taube-bot/shared/contracts';
import type { ChatDependencies } from './chat-dependencies';
import { WAIT_ATTEMPTS, WAIT_RETRY_DELAY_MS } from './chat.constants';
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
 * dispatcher (spec §2.4 step 2). `undefined` when Taube has no such run, or the list failed
 * every time: then the state of the run cannot be confirmed.
 */
async function sessionOfRequest(
  deps: ChatDependencies,
  agentId: AgentId,
  taubeRequestId: RequestId,
): Promise<TaubeSessionId | undefined> {
  const never = new AbortController().signal;
  for (let attempt = 1; attempt <= WAIT_ATTEMPTS; attempt += 1) {
    const listed = await deps.taube.listSessions({ agentId });
    if (listed.ok) {
      const record = listed.value.find(({ requestId }) => requestId === taubeRequestId);
      const id = TaubeSessionId.safeParse(record?.id);
      return id.success ? id.data : undefined;
    }
    deps.logger.warn('listing the runs after the restart failed', { agentId, code: listed.code });
    if (attempt < WAIT_ATTEMPTS) await sleep(deps.clock, WAIT_RETRY_DELAY_MS, never);
  }
  return undefined;
}

/** The chat session the entry's messages belong to, if its prompt was stored. */
function chatSessionOf(deps: ChatDependencies, entry: QueueEntry, run: ChatRunRow | undefined) {
  return (
    run?.chatSessionId ??
    deps.messages.findOfRequest(entry.requestId, 'user')?.chatSessionId ??
    deps.sessions.latestSession(entry.agentId)?.id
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
 * The chat's part of the restart reconcile (spec §2.4 step 3): every `sent` entry gets its
 * turn back. It never sends a follow-up to a run whose state is unknown: a run is only read
 * (`sessions list`, `turns --watch`, `wait`), and a turn runs anew only when no run was ever
 * recorded for it. Runs once the container reconcile has set the agents' states.
 */
export async function reconcileSent(control: TurnControl): Promise<void> {
  const { deps, turns } = control;
  for (const entry of deps.queue.listSent()) {
    const recovery = await recoveryOf(deps, entry);
    void turns.schedule(entry.agentId, () => recover(control, entry, recovery));
  }
}
