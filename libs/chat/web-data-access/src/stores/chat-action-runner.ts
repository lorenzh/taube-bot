import type { Signal } from '@angular/core';
import { patchState, type WritableStateSource } from '@ngrx/signals';
import { type EntityState } from '@ngrx/signals/entities';
import { CHAT_ERROR, type ChatMessage, type ChatSessionId } from '@taube-bot/chat/contracts';
import { QUEUE_ERROR } from '@taube-bot/queue/contracts';
import type { AgentId, RequestId } from '@taube-bot/shared/contracts';
import type { ApiResult, ChatApi } from '../api/chat-api';
import type { ChatStoreState } from './chat-store.state';
import type { RetryTarget } from './retry-target';

/** What the actions need of the store; the real store has more. */
export interface ActionStore extends WritableStateSource<
  ChatStoreState & EntityState<ChatMessage>
> {
  readonly agentId: Signal<AgentId | null>;
  readonly withoutMemory: Signal<boolean>;
  readonly selectedSessionId: Signal<ChatSessionId | null>;
  readonly explicitResume: Signal<boolean>;
  readonly sessionsLoading: Signal<boolean>;
  readonly followRequest: Signal<RequestId | null>;
  followSent(): Promise<void>;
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

/** Target the selected session. The server applies its idle policy unless explicitly resumed. */
export async function sendMessage(
  store: ActionStore,
  api: ChatApi,
  content: string,
  replyTo?: RequestId,
): Promise<boolean> {
  const id = store.selectedSessionId();
  if (store.sending() || store.sessionsLoading() || (id === null && store.followRequest()))
    return false;
  const fresh = id === null || replyTo !== undefined;
  const options = fresh
    ? { replyTo, withoutMemory: store.withoutMemory() || undefined }
    : { chatSessionId: id, explicitResume: store.explicitResume() };
  patchState(store, { sending: true });
  const sent = await runAction(store, async (agentId) => {
    const entry = await api.send(agentId, content, fresh ? 'new' : 'continue', options);
    if (entry.ok && store.agentId() === agentId) {
      if (entry.value.chatSessionId === null)
        patchState(store, {
          selectedSessionId: null,
          answer: null,
          retriedRequestId: null,
        });
      patchState(store, {
        followRequest: entry.value.requestId,
        explicitResume: false,
        withoutMemory: false,
      });
      void store.refreshState();
      if (entry.value.chatSessionId === null || fresh) void store.followSent();
    }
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
  const sent = await sendMessage(store, api, content);
  if (!sent) patchState(store, { retriedRequestId: null });
  return sent;
}
