import { sessionFailure } from './session-failure';
import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import type { RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import type { ChatAgent, ChatDependencies } from '../chat-dependencies';
import { LOAD_UNSUPPORTED, PREVIOUS_RUN_WAIT_MS } from '../chat.constants';
import type { ActiveTurn } from './active-turns';
import { boundedSignal } from './bounded-signal';
import { dispatchRun, type DispatchError } from './dispatch-run';
import { followRun, type RunEnd } from './follow-run';
import { composePrompt } from './prompt';
import type { SessionPlan } from './session-plan';
import { stopRun, stopsRun } from './stop-run';
import { waitForEnd } from './wait-for-end';

/** What a turn produced; `end` is missing when no run was started. */
export interface TurnOutcome {
  readonly chatSessionId: number;
  readonly sessionId?: TaubeSessionId;
  readonly end?: RunEnd;
  readonly errorCode?: DispatchError;
}

export type Attempt = { readonly continueFailed: true } | { readonly outcome: TurnOutcome };

export interface AttemptInput {
  readonly turn: ActiveTurn;
  readonly agent: ChatAgent;
  readonly plan: SessionPlan;
  readonly taubeRequestId: RequestId;
}

/**
 * Whether the run the chain ends with has ended. Taube refuses a follow-up with a request ID
 * to a run that still runs, so an unconfirmed run is waited for, but not for long.
 */
async function previousRunEnded(deps: ChatDependencies, turn: ActiveTurn, plan: SessionPlan) {
  if (plan.kind === 'new' || plan.from.ended) return true;
  const { taubeSessionId, taubeRequestId } = plan.from;
  if (taubeSessionId === null) return false;
  const bounded = boundedSignal(deps.clock, PREVIOUS_RUN_WAIT_MS, turn.halt.signal);
  const record = await waitForEnd(deps, {
    agentId: turn.agentId,
    sessionId: taubeSessionId,
    signal: bounded.signal,
  });
  bounded.dispose();
  if (record !== undefined) deps.sessions.markRunEnded(taubeRequestId);
  return record !== undefined;
}

/**
 * The adapter could not load the native session of the follow-up (spec §9.4): Taube fails
 * the run with `load_unsupported`, or without a turn (`turnNumber` null).
 */
const continuationFailed = ({ record }: RunEnd) =>
  record?.status === 'failed' &&
  !sessionFailure(record.failure?.code) &&
  (record.failure?.code === LOAD_UNSUPPORTED || (record.turnNumber ?? null) === null);

function composeContext(
  deps: ChatDependencies,
  { turn, agent, plan }: Omit<AttemptInput, 'taubeRequestId'>,
  header: string,
  fallback: string | undefined,
) {
  const message = turn.entry.content;
  return turn.entry.kind === 'message'
    ? deps.context?.dispatch({
        agent: agent.id,
        session: plan.chatSessionId,
        request: turn.entry.requestId,
        message,
        header,
        fallback,
        mode: plan.kind === 'continue' ? 'resume' : plan.fresh ? 'fresh' : 'fallback',
      })
    : undefined;
}
function preparePrompt(deps: ChatDependencies, { turn, agent, plan }: AttemptInput) {
  const fallback = plan.kind === 'new' ? plan.handover : undefined;
  const message = turn.entry.content;
  const since =
    deps.messages
      .newestFirst({ agentId: agent.id, chatSessionId: plan.chatSessionId, limit: 100 })
      .find((m) => m.role === 'agent')?.createdAt ?? '';
  const subagents = deps.subagentHeader?.(agent.id, since, plan.chatSessionId);
  const report = deps.proposalReport?.(agent.id);
  const decisions = report?.text;
  const header = composePrompt({
    workingMode: agent.workingMode,
    browserTools: !!deps.context,
    subagents,
    decisions,
    message: '',
  }).trimEnd();
  const context = composeContext(deps, { turn, agent, plan }, header, fallback);
  const handover = context?.handover ?? fallback;
  const prompt = composePrompt({
    decisions,
    subagents,
    workingMode: agent.workingMode,
    browserTools: !!deps.context,
    handover,
    message,
  });
  return { prompt, report, valid: context?.valid };
}
/** Dispatches the run and follows it to its end; `undefined` when the dispatch failed. */
async function dispatchAndFollow(deps: ChatDependencies, input: AttemptInput) {
  const { turn, agent, plan, taubeRequestId } = input;
  const { prompt, report, valid } = preparePrompt(deps, input);
  const from = plan.kind === 'continue' ? (plan.from.taubeSessionId ?? undefined) : undefined;
  const request = { chatSessionId: plan.chatSessionId, from, prompt, taubeRequestId, valid };
  const dispatched = await dispatchRun(deps, { turn, agent, request });
  if (!dispatched.ok) return dispatched;
  report?.delivered();
  // "Stopp" while the dispatch ran: the run exists only now.
  if (stopsRun(turn)) stopRun(deps, turn);
  const end = await followRun(deps, turn, dispatched.value);
  if (end.record !== undefined) deps.sessions.markRunEnded(taubeRequestId);
  return { ok: true as const, sessionId: dispatched.value, end };
}

function shouldWait({ turn, plan }: AttemptInput) {
  return plan.kind === 'new' && plan.fresh && turn.entry.kind === 'message';
}
/** One run of the turn: dispatch, live answer, end (spec §9.4 steps 2 to 4). */
export async function attemptRun(deps: ChatDependencies, input: AttemptInput): Promise<Attempt> {
  const { turn, plan } = input;
  const continuing = plan.kind === 'continue';
  const { chatSessionId } = plan;
  if (!(await previousRunEnded(deps, turn, plan))) return { continueFailed: true };
  if (shouldWait(input))
    await deps.context?.wait(input.agent.id, chatSessionId, () => turn.abortReason !== undefined);
  // Aborted before anything was sent: no run to start.
  if (turn.abortReason !== undefined) return { outcome: { chatSessionId } };
  const run = await dispatchAndFollow(deps, input);
  // Only a dispatch Taube refused falls back to a new session; one that may have started a
  // run fails the turn, so no second run starts beside it and the user can send again.
  if (!run.ok) {
    return continuing && run.code === CHAT_ERROR.dispatchFailed
      ? { continueFailed: true }
      : { outcome: { chatSessionId, errorCode: run.code } };
  }
  if (continuing && continuationFailed(run.end)) return { continueFailed: true };
  return { outcome: { chatSessionId, sessionId: run.sessionId, end: run.end } };
}
