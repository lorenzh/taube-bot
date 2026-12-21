import { TestBed } from '@angular/core/testing';
import type { CanActivateFn, UrlTree } from '@angular/router';
import { ok } from '@taube-bot/shared/contracts';
import { authProviders } from '../testing';
import { loginGuard, setupGuard, signedInGuard } from './auth-guards';

function setup({ session, setupRequired }: { session: boolean; setupRequired: boolean }) {
  TestBed.configureTestingModule({
    providers: authProviders({
      api: {
        hasSession: () => Promise.resolve(ok(session)),
        setupStatus: () => Promise.resolve(ok({ setupRequired })),
      },
    }),
  });
  return (guard: CanActivateFn) =>
    TestBed.runInInjectionContext(() =>
      guard({} as never, { url: '/settings' } as never),
    ) as Promise<boolean | UrlTree>;
}

const path = (result: boolean | UrlTree) =>
  typeof result === 'boolean' ? result : result.toString();

describe('auth guards', () => {
  it('§11.4: a signed-in device reaches the app', async () => {
    const run = setup({ session: true, setupRequired: false });

    expect(await run(signedInGuard)).toBe(true);
  });

  it('§11.4: a signed-out device goes to the login', async () => {
    const run = setup({ session: false, setupRequired: false });

    expect(path(await run(signedInGuard))).toBe('/login');
  });

  it('§11.4: while no passkey exists, every page leads to the setup', async () => {
    const run = setup({ session: false, setupRequired: true });

    expect(path(await run(signedInGuard))).toBe('/setup');
    expect(path(await run(loginGuard))).toBe('/setup');
    expect(await run(setupGuard)).toBe(true);
  });

  it('§11.4: after the first passkey the setup page stays open for a recovery token', async () => {
    const run = setup({ session: false, setupRequired: false });

    expect(await run(setupGuard)).toBe(true);
    expect(await run(loginGuard)).toBe(true);
  });

  it('§11.4: a signed-in device has no use for login and setup', async () => {
    const run = setup({ session: true, setupRequired: false });

    expect(path(await run(loginGuard))).toBe('/');
    expect(path(await run(setupGuard))).toBe('/');
  });
});
