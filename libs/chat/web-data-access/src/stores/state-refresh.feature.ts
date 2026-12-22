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
import { runningIn, type ChatStoreState, type StreamedAnswer } from './chat-store.state';
import { joinNewestPage } from './history-merge';

type RefreshStore = WritableStateSource<ChatStoreState & EntityState<ChatMessage>> & {
  [K in 'agentId' | 'followRequest' | 'selectedSessionId']: Signal<ChatStoreState[K]>;
} & {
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
  const stale = answer !== null && answer.requestId !== runningIn(chat, store.selectedSessionId());
  patchState(store, { chat, answer: stale ? null : answer });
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
      const followSent = () => resolveSent(store, api);
      return {
        followSent,
        /** Drops the answers still on their way: a live update is newer than they are. */
        invalidateState(): void {
          latest += 1;
        },
        async refreshState(): Promise<void> {
          const agentId = store.agentId();
          if (agentId === null) return;
          const ticket = ++latest;
          const chat = await api.state(agentId);
          if (ticket === latest && store.agentId() === agentId && chat.ok) {
            applyState(store, chat.value);
          }
        },
        async resync(): Promise<void> {
          const agentId = store.agentId();
          if (agentId === null) return;
          const ticket = ++latest;
          const chatSessionId = store.selectedSessionId();
          const [chat, page] = await Promise.all([
            api.state(agentId),
            chatSessionId === null ? null : api.page(agentId, { chatSessionId }),
            followSent(),
          ]);
          if (ticket !== latest || store.agentId() !== agentId) return;
          if (chat.ok) applyState(store, chat.value);
          if (page?.ok && store.selectedSessionId() === chatSessionId)
            applyNewestPage(store, page.value);
        },
      };
    }),
  );
}

/** Resolve the first prompt even if its event raced the POST response or a reconnect. */
async function resolveSent(store: RefreshStore, api: ChatApi) {
  const agent = store.agentId();
  const requestId = store.followRequest();
  if (!agent || !requestId) return;
  const page = await api.page(agent, { requestId });
  if (!page.ok || store.agentId() !== agent || store.followRequest() !== requestId) return;
  const id = page.value.messages[0]?.chatSessionId;
  if (id === undefined) return;
  if (store.selectedSessionId() !== id) {
    patchState(store, setAllEntities(page.value.messages), {
      selectedSessionId: id,
      nextBefore: page.value.nextBefore,
      answer: null,
      loadingOlder: false,
      retriedRequestId: null,
    });
  } else applyNewestPage(store, page.value);
  patchState(store, { followRequest: null });
}
