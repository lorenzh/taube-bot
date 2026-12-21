import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthApi, SessionStore } from '@taube-bot/auth/web-data-access';
import { CHAT_SOCKET_FACTORY } from '@taube-bot/chat/web-data-access';
import { err, ok } from '@taube-bot/shared/contracts';
import { provideI18n } from '@taube-bot/shared/i18n';
import { appRoutes } from './app.routes';
import { chatSession } from './chat.routes';

const NO_SOCKET = { onopen: null, onmessage: null, onclose: null, close: () => undefined };

describe('chat route', () => {
  it('§11.5: opens the WebSocket only when a chat page listens, not at the start of the app', async () => {
    const sockets: string[] = [];
    // The session guard is not under test here, so the routes lose it.
    const routes = appRoutes.map((route) => ({ ...route, canActivate: [] }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: CHAT_SOCKET_FACTORY,
          useValue: (url: string) => {
            sockets.push(url);
            return NO_SOCKET;
          },
        },
      ],
    });
    expect(sockets).toEqual([]);

    await RouterTestingHarness.create('/');

    TestBed.inject(HttpTestingController).expectOne('/api/agents').flush([]);
    expect(sockets).toHaveLength(1);
    expect(sockets[0]).toMatch(/\/ws$/);
  });
});

describe('chatSession', () => {
  function setup(hasSession: ReturnType<typeof ok<boolean>> | ReturnType<typeof err<string>>) {
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthApi, useValue: { hasSession: () => Promise.resolve(hasSession) } },
      ],
    });
    return TestBed.runInInjectionContext(chatSession);
  }

  it('§11.4: asks the auth API whether the user is still signed in', async () => {
    expect(await setup(ok(true)).isSignedIn()).toBe(true);
    TestBed.resetTestingModule();
    expect(await setup(ok(false)).isSignedIn()).toBe(false);
  });

  it('§11.4: treats a failed check as signed in, so a lost connection does not log out', async () => {
    expect(await setup(err('auth-client.network')).isSignedIn()).toBe(true);
  });

  it('§11.4: ends the app session when the server closes the socket as signed out', () => {
    const session = setup(ok(true));
    const store = TestBed.inject(SessionStore);

    session.expire();

    expect(store.status()).toBe('signed-out');
  });
});
