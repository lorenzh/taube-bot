import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import {
  removeAllEntities,
  setAllEntities,
  setEntities,
  withEntities,
} from '@ngrx/signals/entities';
import { CHAT_ERROR, type ChatMessage } from '@taube-bot/chat/contracts';
import { ChatApi } from '../api/chat-api';
import { INITIAL_CHAT_STATE, type ChatStoreState } from './chat-store.state';
import { retryTargetOf } from './retry-target';
import { withChatActions } from './chat-actions.feature';
import { withStateRefresh } from './state-refresh.feature';
import { withChatEvents } from './chat-events.feature';
import { loadChat } from './load-chat';

/** Messages by ID, so the history stays in order however pages and events arrive. */
const byId = (a: ChatMessage, b: ChatMessage) => a.id - b.id;

/**
 * The chat of the open agent (spec §9.4, §11.1): the history in pages of 50, the state the
 * server keeps (pause, running turn, waiting messages, container) and the answer that is
 * streaming in. Provided by the chat page, so every opened chat starts clean.
 */
export const ChatStore = signalStore(
  withEntities<ChatMessage>(),
  withState<ChatStoreState>(INITIAL_CHAT_STATE),
  withComputed(({ entities, chat, actionFailure, retriedRequestId }) => {
    const messages = computed(() => [...entities()].sort(byId));
    return {
      messages,
      runningRequestId: computed(() => chat()?.runningRequestId ?? null),
      /** Waiting messages whose turn has not started: once it has, its prompt is in the history. */
      waiting: computed(() => {
        const started = new Set(messages().map(({ requestId }) => requestId));
        return (chat()?.waiting ?? []).filter(({ requestId }) => !started.has(requestId));
      }),
      /** "Neue Session" or a backend change: the next message opens a new session. */
      startsNewSession: computed(() => chat() !== null && chat()?.chatSessionId === null),
      deleting: computed(() => actionFailure() === CHAT_ERROR.agentDeleting),
      /** The failed answer "Erneut versuchen" sends again, with the text that was sent. */
      retryTarget: computed(() => retryTargetOf(messages(), chat(), retriedRequestId())),
    };
  }),
  withStateRefresh(),
  withMethods((store, api = inject(ChatApi)) => ({
    /** Opens the chat of an agent: its record, its state and the newest 50 messages. */
    async open(agentId: ChatStoreState['agentId'] & string): Promise<void> {
      patchState(store, removeAllEntities(), { ...INITIAL_CHAT_STATE, agentId, phase: 'loading' });
      const loaded = await loadChat(api, agentId);
      if (store.agentId() !== agentId) return;
      if (!loaded.ok) {
        patchState(store, { phase: 'failed', failure: loaded.code });
        return;
      }
      const { agent, chat, page } = loaded.value;
      patchState(store, setAllEntities(page.messages), {
        agent,
        chat,
        nextBefore: page.nextBefore,
        phase: 'ready',
      });
    },
    /** Shows a failure instead of a chat, e.g. for an agent ID that cannot exist. */
    fail: (code: string) =>
      patchState(store, removeAllEntities(), {
        ...INITIAL_CHAT_STATE,
        phase: 'failed',
        failure: code,
      }),
    /** The page before the oldest message (spec §11.1: cursor pagination, 50 per page). */
    async loadOlder(): Promise<void> {
      const agentId = store.agentId();
      const before = store.nextBefore();
      if (agentId === null || before === null || store.loadingOlder()) return;
      patchState(store, { loadingOlder: true });
      const page = await api.page(agentId, { before });
      if (store.agentId() !== agentId) return;
      if (page.ok) {
        patchState(store, setEntities(page.value.messages), {
          nextBefore: page.value.nextBefore,
          loadingOlder: false,
        });
      } else {
        patchState(store, { loadingOlder: false, actionFailure: page.code });
      }
    },
  })),
  withChatActions(),
  withChatEvents(),
);
