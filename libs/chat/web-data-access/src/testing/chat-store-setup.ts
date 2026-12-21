import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { ChatApi } from '../api/chat-api';
import { ChatRealtime, type ChatStreamItem } from '../realtime/chat-realtime';
import { ChatStore } from '../stores/chat.store';
import { FakeChatApi } from './fake-chat-api';
import { message } from './fixtures';

export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** An event as `ChatRealtime` hands it on: checked, so its IDs are branded. */
const event = (type: string, payload: unknown) =>
  ({ kind: 'event', event: { seq: 1, type, payload } }) as unknown as ChatStreamItem;

export function setupChatStore() {
  const api = new FakeChatApi();
  const stream = new Subject<ChatStreamItem>();
  TestBed.configureTestingModule({
    providers: [
      ChatStore,
      { provide: ChatApi, useValue: api },
      { provide: ChatRealtime, useValue: { events$: stream.asObservable() } },
    ],
  });
  const store = TestBed.inject(ChatStore);
  store.listen();
  const push = async (type: string, payload: unknown) => {
    stream.next(event(type, payload));
    await settle();
  };
  const history = (count: number) => {
    api.history = Array.from({ length: count }, (_, index) => message(index + 1));
  };
  return { api, store, stream, push, history };
}
