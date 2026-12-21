import { inject } from '@angular/core';
import { signalStoreFeature, type, withMethods } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import type { EntityState } from '@ngrx/signals/entities';
import type { ChatMessage } from '@taube-bot/chat/contracts';
import { pipe, switchMap, tap } from 'rxjs';
import { ChatApi } from '../api/chat-api';
import { ChatRealtime, type ChatStreamItem } from '../realtime/chat-realtime';
import { agentOf, applyChatEvent } from './chat-event-handlers';
import type { ChatStoreState } from './chat-store.state';

/**
 * Applies what the server pushes (spec §11.5): streamed deltas, stored messages, turns,
 * queue changes and the container's state. Anything that changes the pause, the waiting
 * list or the running turn is read from the server again instead of being reconstructed.
 */
export function withChatEvents() {
  return signalStoreFeature(
    {
      state: type<ChatStoreState & EntityState<ChatMessage>>(),
      methods: type<{
        refreshState(): Promise<void>;
        resync(): Promise<void>;
        invalidateState(): void;
      }>(),
    },
    withMethods((store, api = inject(ChatApi), realtime = inject(ChatRealtime)) => {
      const handle = (item: ChatStreamItem) => {
        if (item.kind === 'resync') return void store.resync();
        if (agentOf(item.event) === store.agentId()) {
          applyChatEvent(store, api, item.event);
        }
      };
      return {
        /** Follows the realtime stream while the store lives; the WebSocket opens with it. */
        listen: rxMethod<void>(pipe(switchMap(() => realtime.events$.pipe(tap(handle))))),
      };
    }),
  );
}
