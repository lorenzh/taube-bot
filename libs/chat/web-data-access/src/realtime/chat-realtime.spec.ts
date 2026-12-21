import { TestBed } from '@angular/core/testing';
import { REALTIME_CLOSE } from '@taube-bot/platform/realtime/contracts';
import type { Subscription } from 'rxjs';
import { FakeSocket } from '../testing/fake-socket';
import { AGENT_ID, request } from '../testing/fixtures';
import { ChatRealtime, CHAT_SOCKET_FACTORY, type ChatStreamItem } from './chat-realtime';
import { CHAT_SESSION } from './chat-session';

function setup() {
  const sockets: FakeSocket[] = [];
  const session = { expired: 0 };
  TestBed.configureTestingModule({
    providers: [
      ChatRealtime,
      {
        provide: CHAT_SOCKET_FACTORY,
        useValue: (url: string) => {
          const socket = new FakeSocket(url);
          sockets.push(socket);
          return socket;
        },
      },
      {
        provide: CHAT_SESSION,
        useValue: {
          isSignedIn: () => Promise.resolve(true),
          expire: () => (session.expired += 1),
        },
      },
    ],
  });
  const realtime = TestBed.inject(ChatRealtime);
  const listen = () => {
    const items: ChatStreamItem[] = [];
    const subscription: Subscription = realtime.events$.subscribe((item) => items.push(item));
    return { items, subscription };
  };
  return { realtime, sockets, session, listen };
}

const turn = { agentId: AGENT_ID, requestId: request('req-1'), chatSessionId: 1, state: 'running' };

describe('ChatRealtime', () => {
  it('§11.5: opens no socket until a chat page listens', () => {
    const { sockets } = setup();

    expect(sockets).toHaveLength(0);
  });

  it('§11.5: opens the socket for the first listener and closes it with the last', () => {
    const { sockets, listen, realtime } = setup();

    const first = listen();
    const second = listen();
    first.subscription.unsubscribe();
    expect(sockets[0]?.closed).toBe(false);
    second.subscription.unsubscribe();

    expect(sockets).toHaveLength(1);
    expect(sockets[0]?.closed).toBe(true);
    expect(realtime.status()).toBe('stopped');
  });

  it('§11.5: asks every listener to load its state once the connection is up', () => {
    const { sockets, listen, realtime } = setup();
    const { items } = listen();

    sockets[0]?.hello();

    expect(items).toEqual([{ kind: 'resync' }]);
    expect(realtime.status()).toBe('open');
  });

  it('§11.5: tells a listener that joins an open connection to load its state', () => {
    const { sockets, listen } = setup();
    listen();
    sockets[0]?.hello();

    const late = listen();

    expect(late.items).toEqual([{ kind: 'resync' }]);
  });

  it('§11.5: hands on a checked event with branded IDs to every listener', () => {
    const { sockets, listen } = setup();
    const [a, b] = [listen(), listen()];
    sockets[0]?.hello();

    sockets[0]?.push('chat.turn', turn);

    for (const { items } of [a, b]) {
      expect(items.at(-1)).toMatchObject({ kind: 'event', event: { type: 'chat.turn' } });
    }
  });

  it('§10.4: drops an event whose payload does not match the contract', () => {
    const { sockets, listen } = setup();
    const { items } = listen();
    sockets[0]?.hello();

    sockets[0]?.push('chat.turn', { ...turn, state: 'exploded' });

    expect(items).toEqual([{ kind: 'resync' }]);
  });

  it('§11.4: ends the app session when the server says the user is signed out', () => {
    const { sockets, listen, session, realtime } = setup();
    listen();
    sockets[0]?.hello();

    sockets[0]?.onclose?.(new CloseEvent('close', { code: REALTIME_CLOSE.sessionEnded }));

    expect(session.expired).toBe(1);
    expect(realtime.status()).toBe('signed-out');
  });
});
