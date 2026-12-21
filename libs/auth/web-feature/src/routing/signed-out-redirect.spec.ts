import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { SessionStore } from '@taube-bot/auth/web-data-access';
import { ok } from '@taube-bot/shared/contracts';
import { authProviders } from '../testing';
import { provideSignedOutRedirect } from './signed-out-redirect';

function setup() {
  TestBed.configureTestingModule({
    providers: [
      ...authProviders({
        api: { hasSession: () => Promise.resolve(ok(true)) },
        ceremonies: { signIn: () => Promise.resolve(ok(undefined)) },
      }),
      provideRouter([{ path: '**', children: [] }]),
      provideSignedOutRedirect(),
    ],
  });
  return { session: TestBed.inject(SessionStore), router: TestBed.inject(Router) };
}

describe('provideSignedOutRedirect', () => {
  it('§11.4: a signed-in device that loses its session lands on the login', async () => {
    const { session, router } = setup();
    await router.navigateByUrl('/settings');
    await session.check();
    TestBed.tick();

    session.expire();
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));

    expect(router.url).toBe('/login');
  });

  it('§11.4: the first check of a signed-out device is not a loss', async () => {
    const { session, router } = setup();
    await router.navigateByUrl('/setup');
    TestBed.tick();

    session.expire();
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));

    expect(router.url).toBe('/setup');
  });
});
