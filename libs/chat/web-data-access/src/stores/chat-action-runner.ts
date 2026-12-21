import type { Signal } from '@angular/core';
import { patchState, type WritableStateSource } from '@ngrx/signals';
import { CHAT_ERROR, type SendMessageInput } from '@taube-bot/chat/contracts';
import { QUEUE_ERROR } from '@taube-bot/queue/contracts';
import type { AgentId, RequestId } from '@taube-bot/shared/contracts';
import type { ApiResult, ChatApi } from '../api/chat-api';
import type { ChatStoreState } from './chat-store.state';
import type { RetryTarget } from './retry-target';

/** What the actions need of the store; the real store has more. */
export interface ActionStore extends WritableStateSource<ChatStoreState> {
  readonly agentId: Signal<AgentId | null>;
  readonly sending: Signal<boolean>;
  readonly retriedRequestId: Signal<RequestId | null>;
  refreshState(): Promise<void>;
}

/** Codes that mean the server's state differs from ours: read it again instead of failing. */
const STALE = new Set<string>([
  CHAT_ERROR.noTurnRunning,
  QUEUE_ERROR.notFound,
  QUEUE_ERROR.invalidTransition,
]);

/**
 * Runs a call for the open agent. A failure stays in `actionFailure` until the next action;
 * a stale one reads the state again instead. `true` when the server accepted the call.
 */
export async function runAction(
  store: ActionStore,
  call: (agentId: AgentId) => Promise<ApiResult<unknown>>,
): Promise<boolean> {
  const agentId = store.agentId();
  if (agentId === null) return false;
  patchState(store, { actionFailure: null });
  const outcome = await call(agentId);
  if (store.agentId() !== agentId) return false;
  if (!outcome.ok && STALE.has(outcome.code)) void store.refreshState();
  else if (!outcome.ok) patchState(store, { actionFailure: outcome.code });
  return outcome.ok;
}

/** Queues a message; after a pause `mode` is the user's choice. A second click waits. */
export async function sendMessage(
  store: ActionStore,
  api: ChatApi,
  { content, mode, replyTo }: SendMessageInput,
): Promise<boolean> {
  if (store.sending()) return false;
  patchState(store, { sending: true });
  const sent = await runAction(store, async (agentId) => {
    const entry = await api.send(agentId, content, mode, replyTo);
    if (entry.ok) void store.refreshState();
    return entry;
  });
  patchState(store, { sending: false });
  return sent;
}

/**
 * "Erneut versuchen": sends the prompt of a failed answer again. The failed answer is marked
 * before the call and stays marked while the state still lacks the new waiting message, so
 * a second click cannot send it twice; a refused send takes the mark back.
 */
export async function retryFailedAnswer(
  store: ActionStore,
  api: ChatApi,
  { failed, content }: RetryTarget,
): Promise<boolean> {
  if (store.retriedRequestId() === failed.requestId || store.sending()) return false;
  patchState(store, { retriedRequestId: failed.requestId });
  const sent = await sendMessage(store, api, { content, mode: 'continue' });
  if (!sent) patchState(store, { retriedRequestId: null });
  return sent;
}
