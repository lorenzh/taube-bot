import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { AUTH_CLIENT_ERROR } from '@taube-bot/auth/web-data-access';
import { err, ok } from '@taube-bot/shared/contracts';
import { authProviders, type AuthFakes, byTestId, untilTextsLoaded } from '../testing';
import LoginPage from './login.page';
import SetupPage from './setup.page';

function setup(fakes: AuthFakes) {
  TestBed.configureTestingModule({
    providers: [
      ...authProviders(fakes),
      provideRouter([
        { path: 'settings', children: [] },
        { path: '', children: [] },
      ]),
    ],
  });
  return TestBed.inject(Router);
}

async function render(page: Type<unknown>) {
  const fixture = TestBed.createComponent(page);
  await untilTextsLoaded(fixture, 'h2');
  return { fixture, element: fixture.nativeElement as HTMLElement };
}

function type(input: HTMLInputElement | undefined, value: string) {
  if (!input) throw new Error('input missing');
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

describe('LoginPage', () => {
  it('§11.4: signing in with a passkey opens the app', async () => {
    const router = setup({ ceremonies: { signIn: () => Promise.resolve(ok(undefined)) } });
    const { fixture, element } = await render(LoginPage);
    expect(element.querySelector('h2')?.textContent).toBe('Anmelden');

    byTestId(element, 'sign-in')[0]?.click();
    await fixture.whenStable();

    expect(router.url).toBe('/');
  });

  it('§11.4: a dismissed passkey prompt stays on the page and says why', async () => {
    const router = setup({
      ceremonies: { signIn: () => Promise.resolve(err(AUTH_CLIENT_ERROR.cancelled)) },
    });
    await router.navigateByUrl('/settings');
    const { fixture, element } = await render(LoginPage);

    byTestId(element, 'sign-in')[0]?.click();
    await fixture.whenStable();

    expect(router.url).toBe('/settings');
    expect(byTestId(element, 'failure')[0]?.textContent).toContain('abgebrochen');
  });

  it('§11.4: the login links to the setup, where a recovery token is entered', async () => {
    setup({});
    const { element } = await render(LoginPage);

    const link = byTestId(element, 'setup-link')[0] as HTMLAnchorElement;

    expect(link.textContent).toContain('Setup-Token eingeben');
    expect(link.getAttribute('href')).toBe('/setup');
  });

  it('§10.4: the page is in English after a switch of the language', async () => {
    setup({});
    const { fixture, element } = await render(LoginPage);

    TestBed.inject(TranslocoService).setActiveLang('en');

    await vi.waitFor(() => expect(element.querySelector('h2')?.textContent).toBe('Sign in'));
    await fixture.whenStable();
    expect(byTestId(element, 'sign-in')[0]?.textContent).toContain('Sign in with passkey');
  });
});

describe('SetupPage', () => {
  it('§11.4: the setup token and a passkey name register the first owner and open the settings', async () => {
    const register = vi.fn().mockResolvedValue(ok(undefined));
    const router = setup({ ceremonies: { register } });
    const { fixture, element } = await render(SetupPage);
    expect(element.querySelector('h2')?.textContent).toBe('Einrichtung');

    type(byTestId(element, 'setup-token')[0] as HTMLInputElement, 'token-1');
    await fixture.whenStable();
    byTestId(element, 'setup-submit')[0]?.click();
    await fixture.whenStable();

    expect(register).toHaveBeenCalledWith({
      name: 'Mein Gerät',
      setupToken: 'token-1',
      createSession: true,
    });
    expect(router.url).toBe('/settings');
  });

  it('§11.4: an expired setup token keeps the page and shows the reason', async () => {
    const router = setup({
      ceremonies: { register: () => Promise.resolve(err('auth.setup-token-invalid')) },
    });
    await router.navigateByUrl('/');
    const { fixture, element } = await render(SetupPage);

    type(byTestId(element, 'setup-token')[0] as HTMLInputElement, 'old-token');
    await fixture.whenStable();
    byTestId(element, 'setup-submit')[0]?.click();
    await fixture.whenStable();

    expect(router.url).toBe('/');
    expect(byTestId(element, 'failure')[0]?.textContent).toContain('ungültig oder abgelaufen');
  });
});
