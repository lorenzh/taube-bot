import { TestBed } from '@angular/core/testing';
import type { RealtimeSocket, RealtimeTimers } from '@taube-bot/platform/realtime/web';
import { ok } from '@taube-bot/shared/contracts';
import { ServerSettingsApi } from './server-settings.api';
import {
  SETTINGS_LIVE_TEST_HOOKS,
  SETTINGS_SESSION_CHECK,
  ServerSettingsLive,
} from './server-settings.live';
import { ServerSettingsStore } from './server-settings.store';
import { view } from './server-settings.test-support';

const STREAM = '6f1c2d3e-4a5b-4c6d-8e7f-8091a2b3c4d5';

class FakeSocket implements RealtimeSocket {
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  constructor(readonly url: string) {}
  close(): void {
    this.onclose?.(new CloseEvent('close', { code: 1000 }));
  }
  receive(message: unknown): void {
    this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(message) }));
  }
}

const timers: RealtimeTimers = { set: () => 1, clear: () => undefined };

function setup() {
  const sockets: FakeSocket[] = [];
  const loads = { count: 0 };
  const api: Pick<ServerSettingsApi, 'load' | 'save'> = {
    load: () => Promise.resolve(ok(view({ revision: 1 }))).finally(() => (loads.count += 1)),
    save: () => Promise.resolve(ok(view())),
  };
  TestBed.configureTestingModule({
    providers: [
      ServerSettingsLive,
      { provide: ServerSettingsApi, useValue: api },
      { provide: SETTINGS_SESSION_CHECK, useValue: () => Promise.resolve(true) },
      {
        provide: SETTINGS_LIVE_TEST_HOOKS,
        useValue: {
          timers,
          createSocket: (url: string) => {
            const socket = new FakeSocket(url);
            sockets.push(socket);
            return socket;
          },
        },
      },
    ],
  });
  const live = TestBed.inject(ServerSettingsLive);
  const store = TestBed.inject(ServerSettingsStore);
  const socket = () => {
    const current = sockets.at(-1);
    if (current === undefined) throw new Error('no socket yet');
    return current;
  };
  return { live, store, sockets, socket, loads };
}

const hello = { kind: 'hello', stream: STREAM, seq: 0 };

function event(seq: number, idleMinutes: number, revision: number) {
  return {
    kind: 'event',
    seq,
    type: 'settings.changed',
    payload: view({ idleMinutes, revision }).settings,
  };
}

describe('ServerSettingsLive', () => {
  afterEach(() => vi.restoreAllMocks());

  it('E73: opens /ws, loads the settings and is editable once the server greeted the device', async () => {
    const { live, store, socket } = setup();

    live.start();
    await Promise.resolve();
    expect(socket().url).toMatch(/^wss?:\/\/.+\/ws$/);
    expect(store.connected()).toBe(false);

    socket().receive(hello);
    await vi.waitFor(() => expect(store.editable()).toBe(true));
  });

  it('E73: a settings.changed event of another device updates the values on this one', async () => {
    const { live, store, socket } = setup();
    live.start();
    socket().receive(hello);
    await vi.waitFor(() => expect(store.settings()).not.toBeNull());

    socket().receive(event(1, 90, 2));

    expect(store.settings()).toMatchObject({ idleMinutes: 90, revision: 2 });
  });

  it('E73: loses the connection: the area turns read-only, the values stay', async () => {
    const { live, store, socket } = setup();
    live.start();
    socket().receive(hello);
    await vi.waitFor(() => expect(store.editable()).toBe(true));

    socket().onclose?.(new CloseEvent('close', { code: 1006 }));

    expect(store.editable()).toBe(false);
    expect(store.settings()?.idleMinutes).toBe(20);
  });

  it('E73: a browser that is offline is read-only even with an open socket, and writable again online', async () => {
    const { live, store, socket } = setup();
    live.start();
    socket().receive(hello);
    await vi.waitFor(() => expect(store.editable()).toBe(true));

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    window.dispatchEvent(new Event('offline'));
    expect(store.editable()).toBe(false);

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    expect(store.editable()).toBe(true);
  });

  it('reloads after a resync, and the second start does not open a second socket', async () => {
    const { live, sockets, socket, loads } = setup();
    live.start();
    live.start();
    socket().receive(hello);
    await vi.waitFor(() => expect(loads.count).toBeGreaterThanOrEqual(2));
    const before = loads.count;

    socket().receive({ kind: 'resync', stream: STREAM, seq: 0 });

    await vi.waitFor(() => expect(loads.count).toBeGreaterThan(before));
    expect(sockets).toHaveLength(1);
  });

  it('stops: closes the socket and the area is read-only', async () => {
    const { live, store, socket } = setup();
    live.start();
    socket().receive(hello);
    await vi.waitFor(() => expect(store.editable()).toBe(true));

    live.stop();

    expect(store.editable()).toBe(false);
    window.dispatchEvent(new Event('online'));
    expect(store.editable()).toBe(false);
  });
});
