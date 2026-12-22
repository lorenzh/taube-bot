import { recordOutcome } from '../context/outcomes';
import { sessionFailure } from './session-failure';
import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import { LAUNCHER_CLIENT_ERROR } from '@taube-bot/platform/launcher-client';
import { TAUBE_ERROR, type DispatchTarget } from '@taube-bot/platform/taube';
import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import {
  err,
  ok,
  type RequestId,
  type Result,
  type TaubeSessionId,
} from '@taube-bot/shared/contracts';
import type { ChatAgent, ChatDependencies } from '../chat-dependencies';
import type { ActiveTurn } from './active-turns';

export interface RunRequest {
  readonly valid?: (() => boolean) | undefined;
  readonly chatSessionId: number;
  /** `undefined` for a new session, else the Taube ID the chain ends with. */
  readonly from: TaubeSessionId | undefined;
  readonly prompt: string;
  readonly taubeRequestId: RequestId;
}

export type DispatchError =
  | typeof CHAT_ERROR.loginExpired
  | typeof CHAT_ERROR.memoryRegistrationFailed
  | typeof CHAT_ERROR.dispatchFailed
  | typeof CHAT_ERROR.dispatchUncertain
  | typeof CHAT_ERROR.sessionModeMissing;

const startIdOf = (status: ContainerStatus) =>
  status.state === 'ready' || status.state === 'working' ? status.startId : null;

function targetOf(deps: ChatDependencies, agent: ChatAgent): DispatchTarget | undefined {
  if (agent.backend !== 'grok') return { backend: agent.backend };
  const sessionMode = deps.grokSessionMode();
  return sessionMode === undefined ? undefined : { backend: 'grok', sessionMode };
}

/**
 * Failures after which Taube may have registered the run: the answer was lost on its way.
 * Taube replays the receipt of a named detached dispatch, so the same call is sent once more
 * with the same request ID; any other failure is Taube's or the launcher's own refusal.
 */
const AMBIGUOUS = new Set<string>([
  LAUNCHER_CLIENT_ERROR.unreachable,
  LAUNCHER_CLIENT_ERROR.timeout,
  LAUNCHER_CLIENT_ERROR.aborted,
  LAUNCHER_CLIENT_ERROR.interrupted,
  LAUNCHER_CLIENT_ERROR.invalidResponse,
  TAUBE_ERROR.invalidOutput,
]);

/**
 * Taube's codes for a request ID whose first attempt it cannot rule out (parallel jobs). Taube
 * prints them as `failure.code` of the JSON on stdout; stderr holds only the message.
 */
const UNCERTAIN_CODES = new Set(['request_start_uncertain', 'request_id_conflict']);

type Receipt = Awaited<ReturnType<ChatDependencies['taube']['dispatchNew']>>;

/**
 * Whether a run may exist after the failed dispatch: the replay was lost as well, Taube says
 * the request ID may already have started a run, or it sent the prompt without a receipt
 * (`promptDelivered: null`). A second run must not start then.
 */
function mayHaveStarted(receipt: Receipt & { ok: false }): boolean {
  if (AMBIGUOUS.has(receipt.code)) return true;
  if (receipt.code !== TAUBE_ERROR.commandFailed) return false;
  return receipt.deliveryUnknown === true || UNCERTAIN_CODES.has(receipt.failureCode ?? '');
}

/** Sends the dispatch, and once more with the same request ID when its receipt was lost. */
async function sendWithReplay(deps: ChatDependencies, agent: ChatAgent, request: RunRequest) {
  const pending = send(deps, agent, request);
  if (pending === undefined) return undefined;
  const receipt = await pending;
  if (receipt.ok || !AMBIGUOUS.has(receipt.code)) return receipt;
  if (request.valid && !request.valid()) return receipt;
  deps.logger.warn('the receipt of a dispatch was lost; replaying it', {
    agentId: agent.id,
    code: receipt.code,
  });
  return (await send(deps, agent, request)) ?? receipt;
}

function send(deps: ChatDependencies, agent: ChatAgent, request: RunRequest) {
  if (deps.modeMissing?.(agent.backend)) return undefined;
  const common = {
    ...(deps.context ? { skillTools: true } : {}),
    ...(deps.context?.toolsEnabled(agent.id, request.chatSessionId) ? { memoryTools: true } : {}),
    agentId: agent.id,
    requestId: request.taubeRequestId,
    prompt: request.prompt,
  };
  if (request.from !== undefined) {
    return deps.taube.dispatchFollowUp({ ...common, sessionId: request.from });
  }
  const target = targetOf(deps, agent);
  if (target === undefined) return undefined;
  const selection = { model: agent.model ?? undefined, effort: agent.effort ?? undefined };
  return deps.taube.dispatchNew({ ...common, ...selection, target });
}

interface Launch {
  turn: ActiveTurn;
  agent: ChatAgent;
  request: RunRequest;
}
function recordReceipt(
  deps: ChatDependencies,
  { turn, agent, request }: Launch,
  receipt: Receipt | undefined,
) {
  if (turn.entry.kind === 'message') {
    recordOutcome(deps.logger, () =>
      deps.context?.outcome.dispatched(
        {
          agentId: agent.id,
          chatSessionId: request.chatSessionId,
          requestId: turn.entry.requestId,
        },
        agent.backend,
        receipt?.ok === true,
      ),
    );
  }
}
/**
 * Starts the Taube run of the turn with `--detach` and the request ID (spec §9.4 step 2).
 * The run is recorded before the dispatch, so a restart finds it by its request ID even when
 * the receipt never arrived (spec §2.4).
 */
export async function dispatchRun(
  deps: ChatDependencies,
  launch: Launch,
): Promise<Result<TaubeSessionId, DispatchError>> {
  const { turn, agent, request } = launch;
  deps.sessions.insertRun({
    chatSessionId: request.chatSessionId,
    agentId: agent.id,
    queueRequestId: turn.entry.requestId,
    taubeRequestId: request.taubeRequestId,
    taubeSessionId: null,
    startId: startIdOf(deps.runtime.status(agent.id)),
    ended: false,
    createdAt: deps.clock.now().toISOString(),
  });
  turn.dispatching = true;
  const receipt = await sendWithReplay(deps, agent, request);
  turn.dispatching = false;
  recordReceipt(deps, launch, receipt);
  if (receipt === undefined) return err(CHAT_ERROR.sessionModeMissing);
  if (!receipt.ok) {
    deps.logger.warn('dispatching a turn failed', { agentId: agent.id, code: receipt.code });
    const hint =
      receipt.code === TAUBE_ERROR.commandFailed ? sessionFailure(receipt.failureCode) : undefined;
    if (hint) return err(hint);
    return err(mayHaveStarted(receipt) ? CHAT_ERROR.dispatchUncertain : CHAT_ERROR.dispatchFailed);
  }
  const { sessionId } = receipt.value;
  deps.sessions.attachRun(request.taubeRequestId, sessionId);
  deps.queue.attachSession(turn.entry.requestId, sessionId);
  turn.session = sessionId;
  return ok(sessionId);
}
