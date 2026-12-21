import { inject, type Signal } from '@angular/core';
import {
  patchState,
  signalStoreFeature,
  type,
  withMethods,
  type WritableStateSource,
} from '@ngrx/signals';
import { setAllEntities, setEntities, type EntityState } from '@ngrx/signals/entities';
import type { ChatMessage, ChatMessageId, ChatPage, ChatState } from '@taube-bot/chat/contracts';
import { ChatApi } from '../api/chat-api';
import type { ChatStoreState, StreamedAnswer } from './chat-store.state';
import { joinNewestPage } from './history-merge';

type RefreshStore = WritableStateSource<ChatStoreState & EntityState<ChatMessage>> & {
  readonly answer: Signal<StreamedAnswer | null>;
  readonly nextBefore: Signal<ChatMessageId | null>;
  readonly entityMap: Signal<Record<string | number, ChatMessage>>;
};

/**
 * Takes the server's state and drops a streamed answer that is not the running turn: its
 * end event may have been missed (a reconnect, a resync), and nothing else would remove it.
 */
function applyState(store: RefreshStore, chat: ChatState): void {
  const answer = store.answer();
  const stale = answer !== null && answer.requestId !== chat.runningRequestId;
  patchState(store, stale ? { chat, answer: null } : { chat });
}

/** Joins the newest page to the history; older pages the reader loaded stay. */
function applyNewestPage(store: RefreshStore, page: ChatPage) {
  const loaded = Object.values(store.entityMap());
  const join = joinNewestPage(loaded, store.nextBefore(), page);
  const messages = join.replace ? setAllEntities : setEntities;
  patchState(store, messages(page.messages), { nextBefore: join.nextBefore });
}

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
            applyState(store, chat.value);
          }
        },
        async resync(): Promise<void> {
          const agentId = store.agentId();
          if (agentId === null) return;
          latest += 1;
          const ticket = latest;
          const [chat, page] = await Promise.all([api.state(agentId), api.page(agentId)]);
          if (ticket !== latest || store.agentId() !== agentId) return;
          if (chat.ok) applyState(store, chat.value);
          if (page.ok) applyNewestPage(store, page.value);
        },
      };
    }),
  );
}
