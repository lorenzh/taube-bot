import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ok } from '@taube-bot/shared/contracts';
import { SessionStore } from '../stores/session.store';
import { AuthApi } from './auth-api';
import { unauthorizedInterceptor } from './unauthorized.interceptor';

async function signedInApp() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([unauthorizedInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthApi, useValue: { hasSession: () => Promise.resolve(ok(true)) } },
    ],
  });
  const session = TestBed.inject(SessionStore);
  await session.check();
  return {
    session,
    http: TestBed.inject(HttpClient),
    backend: TestBed.inject(HttpTestingController),
  };
}

describe('unauthorizedInterceptor', () => {
  it('§11.4: a 401 on a signed-in device means the server ended its session', async () => {
    const { session, http, backend } = await signedInApp();

    http.get('/api/agents').subscribe({ error: () => undefined });
    backend
      .expectOne('/api/agents')
      .flush({ code: 'auth.unauthenticated' }, { status: 401, statusText: 'Unauthorized' });

    expect(session.status()).toBe('signed-out');
  });

  it('§11.4: other failures leave the session alone', async () => {
    const { session, http, backend } = await signedInApp();

    http.get('/api/agents').subscribe({ error: () => undefined });
    backend.expectOne('/api/agents').flush(null, { status: 500, statusText: 'Server Error' });

    expect(session.status()).toBe('signed-in');
  });
});
