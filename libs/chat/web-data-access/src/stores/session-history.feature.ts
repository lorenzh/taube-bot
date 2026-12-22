import { inject, type Signal } from '@angular/core';
import {
  patchState,
  signalStoreFeature,
  type,
  withMethods,
  type WritableStateSource,
} from '@ngrx/signals';
import { removeEntities, type EntityState } from '@ngrx/signals/entities';
import type { ChatMessage, ChatSessionId } from '@taube-bot/chat/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { ChatApi, type ApiResult } from '../api/chat-api';
import type { ChatStoreState } from './chat-store.state';

const clearSession = {
  readOnlyId: null,
  selectedSessionId: null,
  explicitResume: false,
  answer: null,
  followRequest: null,
  retriedRequestId: null,
  withoutMemory: false,
};

type Operation<T> = (agentId: AgentId) => Promise<ApiResult<T>>;
type Perform = <T>(call: Operation<T>, success: (value: T) => void) => Promise<boolean>;

type SessionStore = WritableStateSource<State> & {
  [K in 'sessions' | 'selectedSessionId' | 'nextOffset']: Signal<State[K]>;
};
function sessionActions(store: SessionStore, api: ChatApi, perform: Perform) {
  return {
    selectSession: (id: ChatSessionId) =>
      perform(
        (agent) => api.page(agent, { chatSessionId: id }),
        (page) => {
          patchState(store, {
            ...clearSession,
            selectedSessionId: id,
            readOnlyId: page.canResume === false ? id : null,
            explicitResume: true,
          });
        },
      ),
    startNewSession: (withoutMemory = false) =>
      perform(
        (agent) => api.newSession(agent),
        () => patchState(store, { ...clearSession, withoutMemory }),
      ),
    renameSession: (id: ChatSessionId, title: string) =>
      perform(
        (agent) => api.renameSession(agent, id, title.trim()),
        () => {
          patchState(store, {
            sessions: store
              .sessions()
              .map((s) => (s.chatSessionId === id ? { ...s, title: title.trim() } : s)),
          });
        },
      ),
    deleteSession: (id: ChatSessionId, keepMemories = false) =>
      perform(
        (agent) => api.deleteSession(agent, id, keepMemories),
        () => {
          removeSession(store, id);
        },
      ),
  };
}

type State = ChatStoreState & EntityState<ChatMessage>;
export function withSessionHistory() {
  return signalStoreFeature(
    { state: type<State>() },
    withMethods((store, api = inject(ChatApi)) => {
      const perform: Perform = async (call, success) => {
        const agent = store.agentId();
        if (!agent || store.sessionsLoading() || store.sending()) return false;
        patchState(store, { sessionsLoading: true, actionFailure: null });
        const result = await call(agent);
        if (store.agentId() !== agent) return false;
        patchState(store, {
          sessionsLoading: false,
          actionFailure: result.ok ? null : result.code,
        });
        if (result.ok) success(result.value);
        return result.ok;
      };
      const load = (offset: number) =>
        perform(
          (agent) => api.sessions(agent, offset),
          (page) => {
            const merged = offset === 0 ? page.sessions : [...store.sessions(), ...page.sessions];
            const sessions = [...new Map(merged.map((s) => [s.chatSessionId, s])).values()];
            patchState(store, { sessions, nextOffset: page.nextOffset });
          },
        );
      return {
        ...sessionActions(store, api, perform),
        loadSessions: () => load(0),
        loadMoreSessions: () => {
          const offset = store.nextOffset();
          return offset === null ? Promise.resolve(false) : load(offset);
        },
      };
    }),
  );
}

function removeSession(store: SessionStore, id: ChatSessionId) {
  if (store.selectedSessionId() === id) patchState(store, clearSession);
  patchState(
    store,
    removeEntities((m: ChatMessage) => m.chatSessionId === id),
  );
  const next = store.nextOffset();
  patchState(store, {
    sessions: store.sessions().filter((s) => s.chatSessionId !== id),
    nextOffset: next === null ? null : Math.max(0, next - 1),
  });
}
