import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AUTH_CLIENT_ERROR } from '@taube-bot/auth/web-data-access';
import { err, ok } from '@taube-bot/shared/contracts';
import { authProviders, byTestId } from '../testing';
import { signedInGuard } from './auth-guards';
import { authRoutes } from './auth-routes';

async function open(url: string) {
  const signIn = vi.fn().mockResolvedValue(ok(undefined));
  TestBed.configureTestingModule({
    providers: [
      ...authProviders({
        api: {
          hasSession: () => Promise.resolve(ok(false)),
          setupStatus: () => Promise.resolve(ok({ setupRequired: false })),
        },
        ceremonies: { signIn },
      }),
      provideRouter([...authRoutes, { path: '**', canActivate: [signedInGuard], children: [] }]),
    ],
  });
  const harness = await RouterTestingHarness.create(url);
  const router = TestBed.inject(Router);
  async function submit() {
    const button = byTestId(harness.fixture.nativeElement as HTMLElement, 'sign-in')[0];
    if (!button) throw new Error('Missing login button');
    button.click();
    await harness.fixture.whenStable();
  }
  return { router, submit, signIn };
}

describe('chat link on a signed-out device', () => {
  it('returns to the chat after a cancelled prompt and a successful retry', async () => {
    const { router, submit, signIn } = await open('/agents/mira-2');
    expect(router.url).toBe('/login');
    signIn.mockResolvedValueOnce(err(AUTH_CLIENT_ERROR.cancelled));
    await submit();
    expect(router.url).toBe('/login');
    await submit();
    expect(router.url).toBe('/agents/mira-2');
  });

  it('discards the chat when the user leaves login for setup', async () => {
    const { router, submit } = await open('/agents/mira');
    await router.navigateByUrl('/setup');
    await router.navigateByUrl('/login');
    await submit();
    expect(router.url).toBe('/');
  });

  it.each([
    '/agents/mira/settings',
    '/agents/mira?next=/settings',
    '/agents/mira#fragment',
    '/agents/a--b',
    '/agents/a%2Fb',
    '/agents/' + 'a'.repeat(64),
    '/login?returnUrl=/agents/mira',
  ])('opens home after login from %s', async (url) => {
    const { router, submit } = await open(url);
    await submit();
    expect(router.url).toBe('/');
  });
});
