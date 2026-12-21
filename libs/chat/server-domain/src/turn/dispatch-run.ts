import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import type { DispatchTarget } from '@taube-bot/platform/taube';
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
  readonly chatSessionId: number;
  /** `undefined` for a new session, else the Taube ID the chain ends with. */
  readonly from: TaubeSessionId | undefined;
  readonly prompt: string;
  readonly taubeRequestId: RequestId;
}

type DispatchError = typeof CHAT_ERROR.dispatchFailed | typeof CHAT_ERROR.sessionModeMissing;

const startIdOf = (status: ContainerStatus) =>
  status.state === 'ready' || status.state === 'working' ? status.startId : null;

function targetOf(deps: ChatDependencies, agent: ChatAgent): DispatchTarget | undefined {
  if (agent.backend !== 'grok') return { backend: agent.backend };
  const sessionMode = deps.grokSessionMode();
  return sessionMode === undefined ? undefined : { backend: 'grok', sessionMode };
}

function send(deps: ChatDependencies, agent: ChatAgent, request: RunRequest) {
  const common = { agentId: agent.id, requestId: request.taubeRequestId, prompt: request.prompt };
  if (request.from !== undefined) {
    return deps.taube.dispatchFollowUp({ ...common, sessionId: request.from });
  }
  const target = targetOf(deps, agent);
  if (target === undefined) return undefined;
  const selection = { model: agent.model ?? undefined, effort: agent.effort ?? undefined };
  return deps.taube.dispatchNew({ ...common, ...selection, target });
}

/**
 * Starts the Taube run of the turn with `--detach` and the request ID (spec §9.4 step 2).
 * The run is recorded before the dispatch, so a restart finds it by its request ID even when
 * the receipt never arrived (spec §2.4).
 */
export async function dispatchRun(
  deps: ChatDependencies,
  { turn, agent, request }: { turn: ActiveTurn; agent: ChatAgent; request: RunRequest },
): Promise<Result<TaubeSessionId, DispatchError>> {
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
  const pending = send(deps, agent, request);
  if (pending === undefined) return err(CHAT_ERROR.sessionModeMissing);
  const receipt = await pending;
  if (!receipt.ok) {
    deps.logger.warn('dispatching a turn failed', { agentId: agent.id, code: receipt.code });
    return err(CHAT_ERROR.dispatchFailed);
  }
  const { sessionId } = receipt.value;
  deps.sessions.attachRun(request.taubeRequestId, sessionId);
  deps.queue.attachSession(turn.entry.requestId, sessionId);
  turn.session = sessionId;
  return ok(sessionId);
}
