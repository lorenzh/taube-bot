import { DestroyRef, inject, Injectable, InjectionToken } from '@angular/core';
import { REALTIME_PATH, type EventCatalog } from '@taube-bot/platform/realtime/contracts';
import {
  createRealtimeClient,
  realtimeUrl,
  type RealtimeClient,
  type RealtimeSocket,
  type RealtimeStatus,
  type RealtimeTimers,
} from '@taube-bot/platform/realtime/web';
import { SETTINGS_CHANGED, SettingsChanged } from '@taube-bot/settings/contracts';
import { ServerSettingsStore } from './server-settings.store';

/**
 * Whether the session still exists, e.g. from `GET /api/auth/get-session`. The realtime client
 * asks it after repeated failed connects. The auth domain owns the session, and a domain may
 * not import another's data access, so the app provides it (apps/web `settings.routes.ts`).
 */
export const SETTINGS_SESSION_CHECK = new InjectionToken<() => Promise<boolean>>(
  'SETTINGS_SESSION_CHECK',
);

/** Test seams of the connection: a fake socket and fake timers. */
export interface SettingsLiveTestHooks {
  readonly createSocket: (url: string) => RealtimeSocket;
  readonly timers: RealtimeTimers;
}
export const SETTINGS_LIVE_TEST_HOOKS = new InjectionToken<SettingsLiveTestHooks>(
  'SETTINGS_LIVE_TEST_HOOKS',
);

const EVENTS = { [SETTINGS_CHANGED]: SettingsChanged } as const satisfies EventCatalog;

/**
 * Keeps the server settings of this device current while the settings page is open (spec
 * §11.3, E73): listens for `settings.changed`, reloads after a gap, and tells the store whether
 * the device is connected, which makes the server area editable. A device with no network
 * (browser offline) or no WebSocket is read-only.
 *
 * Not `providedIn: 'root'`: the session check comes from the lazy route's providers, which the
 * root injector cannot see. The settings section provides this class itself.
 */
@Injectable()
export class ServerSettingsLive {
  private readonly store = inject(ServerSettingsStore);
  private readonly isSignedIn = inject(SETTINGS_SESSION_CHECK);
  private readonly hooks = inject(SETTINGS_LIVE_TEST_HOOKS, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  private client: RealtimeClient | undefined;
  private socketOpen = false;
  private stopBrowserWatch: (() => void) | undefined;

  constructor() {
    this.destroyRef.onDestroy(() => this.stop());
  }

  /** Loads the settings and opens the connection; a second call does nothing. */
  start(): void {
    if (this.client !== undefined) return;
    void this.store.load();
    this.stopBrowserWatch = this.watchBrowserConnection();
    this.client = createRealtimeClient({
      url: realtimeUrl(window.location, REALTIME_PATH),
      events: EVENTS,
      onEvent: (event) => this.store.applyChanged(event.payload),
      onResync: () => void this.store.load(),
      onStatus: (status) => this.onStatus(status),
      isSignedIn: this.isSignedIn,
      ...(this.hooks ?? {}),
    });
    this.client.start();
  }

  stop(): void {
    this.client?.stop();
    this.client = undefined;
    this.stopBrowserWatch?.();
    this.stopBrowserWatch = undefined;
    this.socketOpen = false;
    this.store.setConnected(false);
  }

  private onStatus(status: RealtimeStatus): void {
    this.socketOpen = status === 'open';
    this.refreshConnected();
    // A change between the first load and the connection would be missed; load again once up.
    if (this.socketOpen) void this.store.load();
  }

  private refreshConnected(): void {
    this.store.setConnected(this.socketOpen && navigator.onLine);
  }

  private watchBrowserConnection(): () => void {
    const refresh = () => this.refreshConnected();
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    return () => {
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
    };
  }
}
