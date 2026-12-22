import type { Signal } from '@angular/core';
import { getState, patchState, type WritableStateSource } from '@ngrx/signals';
import { removeAllEntities, setEntity, type EntityState } from '@ngrx/signals/entities';
import type { ChatMessage, ChatState } from '@taube-bot/chat/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { assertNever } from '@taube-bot/shared/util';
import type { ChatApi } from '../api/chat-api';
import type { ChatEventData, ChatRealtimeEvent } from '../realtime/chat-realtime';
import { runningIn, type ChatStoreState, type StreamedAnswer } from './chat-store.state';
import { applyDelta } from './stream-answer';

/** What the handlers need of the store; the real store has more. */
export interface EventStore extends WritableStateSource<ChatStoreState & EntityState<ChatMessage>> {
  readonly agentId: Signal<AgentId | null>;
  readonly answer: Signal<StreamedAnswer | null>;
  refreshState(): Promise<void>;
  resync(): Promise<void>;
  invalidateState(): void;
}

/** The agent an event is about; the chat of another agent ignores it. */
export function agentOf(event: ChatRealtimeEvent): string {
  return event.type === 'chat.message' ? event.payload.message.agentId : event.payload.agentId;
}

/** A stored message ends the streamed answer it completes; a cut-off one is loaded whole. */
async function onMessage(
  store: EventStore,
  api: ChatApi,
  { message, textOmitted, toolsOmitted }: ChatEventData<'chat.message'>,
): Promise<void> {
  const agentId = store.agentId();
  const full = textOmitted || toolsOmitted ? await api.message(message.agentId, message.id) : null;
  // The user may have opened another agent while the message loaded.
  if (store.agentId() !== agentId) return;
  if (full?.ok === false) return void store.resync();
  const stored = full === null ? message : full.value;
  acceptMessage(store, stored);
}
function acceptMessage(store: EventStore, stored: ChatMessage) {
  const state = getState(store);
  if (state.followRequest === stored.requestId) {
    if (state.selectedSessionId !== stored.chatSessionId)
      switchSession(store, stored.chatSessionId);
    patchState(store, { followRequest: null });
  }
  if (getState(store).selectedSessionId !== stored.chatSessionId) return;
  patchState(store, setEntity(stored));
  if (stored.role === 'agent' && store.answer()?.requestId === stored.requestId) {
    patchState(store, { answer: null });
  }
}

function onTurn(store: EventStore, payload: ChatEventData<'chat.turn'>): void {
  if (payload.state === 'running') {
    if (
      getState(store).followRequest === payload.requestId &&
      getState(store).selectedSessionId !== payload.chatSessionId
    )
      switchSession(store, payload.chatSessionId);
    patchState(store, ({ chat }) => ({
      chat: chat && {
        ...chat,
        runningRequestId: payload.requestId,
        runningSessionId: payload.chatSessionId,
      },
      answer: null,
    }));
  }
  const chat = getState(store).chat;
  if (payload.state === 'ended' && chat?.runningRequestId === payload.requestId)
    patchState(store, {
      answer: null,
      chat: { ...chat, runningRequestId: null, runningSessionId: null },
    });
  void store.refreshState();
}

/** The container the server reported; the setup output of a failure is read separately. */
function onContainer(store: EventStore, { container }: ChatEventData<'chat.container'>): void {
  store.invalidateState();
  const withContainer = (chat: ChatState | null) => (chat === null ? null : { ...chat, container });
  patchState(store, (state) => ({ chat: withContainer(state.chat) }));
  if (container.state === 'error') void store.refreshState();
}

/** Applies one event of the open agent (spec §11.5). */
export function applyChatEvent(store: EventStore, api: ChatApi, event: ChatRealtimeEvent): void {
  switch (event.type) {
    case 'chat.delta': {
      const current = getState(store);
      if (runningIn(current.chat, current.selectedSessionId) !== event.payload.requestId) return;
      return patchState(store, (state) => ({ answer: applyDelta(state.answer, event.payload) }));
    }
    case 'chat.message':
      return void onMessage(store, api, event.payload);
    case 'chat.turn':
      return onTurn(store, event.payload);
    case 'chat.entry':
      if (
        event.payload.status === 'discarded' &&
        getState(store).followRequest === event.payload.requestId
      )
        patchState(store, { followRequest: null });
      return void store.refreshState();
    case 'chat.container':
      return onContainer(store, event.payload);
    default:
      return assertNever(event);
  }
}

function switchSession(store: EventStore, id: number) {
  patchState(store, removeAllEntities(), {
    selectedSessionId: id,
    nextBefore: null,
    loadingOlder: false,
    answer: null,
    retriedRequestId: null,
  });
}
