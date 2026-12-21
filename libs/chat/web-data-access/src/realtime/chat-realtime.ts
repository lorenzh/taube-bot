import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject, Injectable, InjectionToken, signal } from '@angular/core';
import { CHAT_EVENTS } from '@taube-bot/chat/contracts';
import { REALTIME_PATH, type RealtimeEvent } from '@taube-bot/platform/realtime/contracts';
import {
  createRealtimeClient,
  realtimeUrl,
  type RealtimeClient,
  type RealtimeSocket,
  type RealtimeStatus,
} from '@taube-bot/platform/realtime/web';
import { Observable, type Subscriber } from 'rxjs';
import { CHAT_SESSION } from './chat-session';

export type ChatRealtimeEvent = RealtimeEvent<typeof CHAT_EVENTS>;

/** The checked payload of one event type: IDs are branded, unlike the input type of the contract. */
export type ChatEventData<Type extends ChatRealtimeEvent['type']> = Extract<
  ChatRealtimeEvent,
  { type: Type }
>['payload'];

/**
 * What a listener gets: an event, or the request to reload its state because events may be
 * missing (the first connection is up, or the server could not replay after a reconnect).
 */
export type ChatStreamItem =
  { readonly kind: 'event'; readonly event: ChatRealtimeEvent } | { readonly kind: 'resync' };

/**
 * How long the socket stays open after its last listener left. Going from the list to a chat
 * (or back) swaps the page, so the listener of one page leaves just before the next arrives.
 */
export const CHAT_SOCKET_GRACE_MS = 5000;

/** Lets a spec replace the browser's `WebSocket`. */
export const CHAT_SOCKET_FACTORY = new InjectionToken<(url: string) => RealtimeSocket>(
  'CHAT_SOCKET_FACTORY',
);

interface Listener {
  readonly subscriber: Subscriber<ChatStreamItem>;
  /** Whether it was told to load its state since the connection came up. */
  synced: boolean;
}

/**
 * The app's one WebSocket (spec §11.5). It opens with the first listener and closes
 * `CHAT_SOCKET_GRACE_MS` after the last, so nothing connects while no chat page is open and
 * a move between two chat pages keeps it. Events arrive checked against `CHAT_EVENTS`.
 * Events before the connection are not replayed, so a listener that was there when it came
 * up gets a `resync`; one that joins an open connection gets none, because it loads its
 * state after it subscribed, and every event since then reaches it. The app provides it in the lazy route of the chat pages,
 * next to `CHAT_SESSION`, so the realtime code stays out of the initial bundle.
 */
@Injectable()
export class ChatRealtime {
  private readonly session = inject(CHAT_SESSION);
  private readonly location = inject(DOCUMENT).location;
  private readonly socketFactory = inject(CHAT_SOCKET_FACTORY, { optional: true });
  private readonly listeners = new Set<Listener>();
  private client: RealtimeClient | undefined;
  private closeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  readonly status = signal<RealtimeStatus>('stopped');
  readonly events$ = new Observable<ChatStreamItem>((subscriber) => this.attach(subscriber));

  private attach(subscriber: Subscriber<ChatStreamItem>): () => void {
    clearTimeout(this.closeTimer);
    // On an open connection the listener's own load, which follows its subscription, is current.
    const listener: Listener = { subscriber, synced: this.status() === 'open' };
    this.listeners.add(listener);
    if (this.client === undefined) this.start();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.closeTimer = setTimeout(() => this.stopIfIdle(), CHAT_SOCKET_GRACE_MS);
      }
    };
  }

  private stopIfIdle(): void {
    if (this.listeners.size === 0) this.stop();
  }

  private start(): void {
    const socket = this.socketFactory === null ? {} : { createSocket: this.socketFactory };
    this.client = createRealtimeClient({
      ...socket,
      url: realtimeUrl(this.location, REALTIME_PATH),
      events: CHAT_EVENTS,
      onEvent: (event) => this.broadcast({ kind: 'event', event }),
      onResync: () => this.listeners.forEach((listener) => this.sync(listener)),
      onStatus: (status) => this.onStatus(status),
      isSignedIn: () => this.session.isSignedIn(),
    });
    this.client.start();
  }

  private stop(): void {
    clearTimeout(this.closeTimer);
    this.client?.stop();
    this.client = undefined;
    this.status.set('stopped');
  }

  private onStatus(status: RealtimeStatus): void {
    this.status.set(status);
    if (status === 'open')
      this.listeners.forEach((listener) => !listener.synced && this.sync(listener));
    if (status === 'signed-out') this.session.expire();
  }

  private sync(listener: Listener): void {
    listener.synced = true;
    listener.subscriber.next({ kind: 'resync' });
  }

  private broadcast(item: ChatStreamItem): void {
    this.listeners.forEach((listener) => listener.subscriber.next(item));
  }
}
