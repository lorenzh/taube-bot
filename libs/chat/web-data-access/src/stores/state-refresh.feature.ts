import { inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withMethods } from '@ngrx/signals';
import { setAllEntities, type EntityState } from '@ngrx/signals/entities';
import type { ChatMessage } from '@taube-bot/chat/contracts';
import { ChatApi } from '../api/chat-api';
import type { ChatStoreState } from './chat-store.state';

/**
 * Reads the server's view of the chat again: `refreshState` its state, `resync` the state
 * and the newest page after events may have been missed. An answer that arrives after a
 * newer request, or after another agent was opened, is dropped.
 */
export function withStateRefresh() {
  return signalStoreFeature(
    { state: type<ChatStoreState & EntityState<ChatMessage>>() },
    withMethods((store, api = inject(ChatApi)) => {
      let latest = 0;
      return {
        /** Drops the answers still on their way: a live update is newer than they are. */
        invalidateState(): void {
          latest += 1;
        },
        async refreshState(): Promise<void> {
          const agentId = store.agentId();
          if (agentId === null) return;
          latest += 1;
          const ticket = latest;
          const chat = await api.state(agentId);
          if (ticket === latest && store.agentId() === agentId && chat.ok) {
            patchState(store, { chat: chat.value });
          }
        },
        async resync(): Promise<void> {
          const agentId = store.agentId();
          if (agentId === null) return;
          latest += 1;
          const ticket = latest;
          const [chat, page] = await Promise.all([api.state(agentId), api.page(agentId)]);
          if (ticket !== latest || store.agentId() !== agentId) return;
          if (chat.ok) patchState(store, { chat: chat.value });
          // The newest page replaces the history: more than 50 messages may have come since.
          if (page.ok) {
            patchState(store, setAllEntities(page.value.messages), {
              nextBefore: page.value.nextBefore,
            });
          }
        },
      };
    }),
  );
}
