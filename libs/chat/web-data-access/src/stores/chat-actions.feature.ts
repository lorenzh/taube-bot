import { inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withMethods } from '@ngrx/signals';
import type { EntityState } from '@ngrx/signals/entities';
import type { ChatMessage, SendMode } from '@taube-bot/chat/contracts';
import type { RequestId } from '@taube-bot/shared/contracts';
import { ChatApi } from '../api/chat-api';
import { retryFailedAnswer, runAction, sendMessage } from './chat-action-runner';
import type { RetryTarget } from './retry-target';
import type { ChatStoreState } from './chat-store.state';

/**
 * What the user can do in the chat (spec §11.1): send, discard a waiting message, "Stopp",
 * "Neue Session", and "Erneut versuchen" for a container or a failed answer. A failure
 * stays in `actionFailure` until the next action, so the page can show it.
 */
export function withChatActions() {
  return signalStoreFeature(
    {
      state: type<ChatStoreState & EntityState<ChatMessage>>(),
      methods: type<{ refreshState(): Promise<void> }>(),
    },
    withMethods((store, api = inject(ChatApi)) => ({
      send: (content: string, mode: SendMode, replyTo?: RequestId) =>
        sendMessage(store, api, { content, mode, replyTo }),
      dismissFailure(): void {
        patchState(store, { actionFailure: null });
      },
      async discard(requestId: RequestId): Promise<void> {
        const done = await runAction(store, (agentId) => api.discard(agentId, requestId));
        if (!done) return;
        // A discarded retry leaves the failed answer as the newest again.
        patchState(store, { retriedRequestId: null });
        void store.refreshState();
      },
      stop: () => runAction(store, (agentId) => api.stop(agentId)),
      async newSession(): Promise<void> {
        const done = await runAction(store, (agentId) => api.newSession(agentId));
        if (done) void store.refreshState();
      },
      retryContainer: () => runAction(store, (agentId) => api.retryContainer(agentId)),
      /** Sends the prompt of a failed answer again as a new message, once per failed answer. */
      retryFailed: (target: RetryTarget) => retryFailedAnswer(store, api, target),
    })),
  );
}
