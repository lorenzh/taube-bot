import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { SessionStore } from '@taube-bot/auth/web-data-access';
import { err, ok } from '@taube-bot/shared/contracts';
import { authProviders, type AuthFakes, byTestId, untilTextsLoaded } from '../testing';
import { provideSignedOutRedirect } from '../routing/signed-out-redirect';
import { DeviceSettings } from './device-settings';
import { PasskeySettings } from './passkey-settings';

const PHONE = { id: 'pk1', name: 'Pixel 7', createdAt: '2026-03-01T10:00:00.000Z' };
const LAPTOP = { id: 'pk2', name: 'Laptop', createdAt: '2026-03-02T10:00:00.000Z' };

async function render(component: Type<unknown>, fakes: AuthFakes) {
  TestBed.configureTestingModule({
    providers: [...authProviders(fakes), provideRouter([{ path: '**', children: [] }])],
  });
  const fixture = TestBed.createComponent(component);
  await untilTextsLoaded(fixture, 'h3');
  return { fixture, element: fixture.nativeElement as HTMLElement };
}

const names = (element: HTMLElement) =>
  byTestId(element, 'passkey-name').map((name) => name.textContent?.trim());

describe('PasskeySettings', () => {
  it('§11.4: lists the passkeys, recommends a second one and offers no removal of the only one', async () => {
    const { element } = await render(PasskeySettings, {
      api: { listPasskeys: () => Promise.resolve(ok([PHONE])) },
    });

    expect(element.querySelector('h3')?.textContent?.trim()).toBe('Passkeys');
    expect(names(element)).toEqual(['Pixel 7']);
    expect(byTestId(element, 'recommend-second')).toHaveLength(1);
    expect(byTestId(element, 'remove')).toHaveLength(0);
    expect(element.textContent).toContain('Angelegt am');
  });

  it('§11.4: with two passkeys either can be removed and no second one is recommended', async () => {
    const { element } = await render(PasskeySettings, {
      api: { listPasskeys: () => Promise.resolve(ok([PHONE, LAPTOP])) },
    });

    expect(byTestId(element, 'remove')).toHaveLength(2);
    expect(byTestId(element, 'recommend-second')).toHaveLength(0);
  });

  it('§11.4: adds a passkey with the name the user typed', async () => {
    const register = vi.fn().mockResolvedValue(ok(undefined));
    const { fixture, element } = await render(PasskeySettings, {
      api: { listPasskeys: vi.fn().mockResolvedValue(ok([PHONE])) },
      ceremonies: { register },
    });
    const input = byTestId(element, 'new-passkey-name')[0] as HTMLInputElement;
    input.value = 'Laptop';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    byTestId(element, 'add-passkey')[0]?.click();
    await fixture.whenStable();

    expect(register).toHaveBeenCalledWith({ name: 'Laptop', createSession: false });
  });

  it('§11.4: a refused removal shows the reason in the language of the app', async () => {
    const { fixture, element } = await render(PasskeySettings, {
      api: {
        listPasskeys: () => Promise.resolve(ok([PHONE, LAPTOP])),
        removePasskey: () => Promise.resolve(err('auth.last-passkey')),
      },
    });

    byTestId(element, 'remove')[0]?.click();
    await fixture.whenStable();
    byTestId(element, 'confirm-remove')[0]?.click();
    await fixture.whenStable();
    expect(byTestId(element, 'failure')[0]?.textContent).toContain('letzte Passkey');
    TestBed.inject(TranslocoService).setActiveLang('en');

    await vi.waitFor(() =>
      expect(byTestId(element, 'failure')[0]?.textContent).toContain('last passkey'),
    );
    expect(element.querySelector('h3')?.textContent?.trim()).toBe('Passkeys');
  });
});

const DEVICE = {
  signedInAt: '2026-03-01T10:00:00.000Z',
  lastActiveAt: new Date().toISOString(),
  expiresAt: '2026-03-31T11:00:00.000Z',
  ipAddress: null,
  passkeyName: 'Pixel 7',
};
const PIXEL = {
  ...DEVICE,
  id: 'd1',
  current: true,
  userAgent:
    'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
};
const DESKTOP = {
  ...DEVICE,
  id: 'd2',
  current: false,
  passkeyName: 'Laptop',
  userAgent:
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
};

describe('DeviceSettings', () => {
  it('§11.4: lists the devices with browser, system and passkey, and marks this one', async () => {
    const { element } = await render(DeviceSettings, {
      api: { listDevices: () => Promise.resolve(ok([PIXEL, DESKTOP])) },
    });
    const rows = byTestId(element, 'device').map((row) =>
      row.textContent?.replace(/\s+/g, ' ').trim(),
    );

    expect(rows[0]).toContain('Chrome auf Android');
    expect(rows[0]).toContain('Dieses Gerät');
    expect(rows[0]).toContain('Passkey Pixel 7');
    expect(rows[1]).toContain('Chrome auf Linux');
    expect(rows[1]).not.toContain('Dieses Gerät');
  });

  it('§11.4: "Alle abmelden" signs this device out and leads to the login', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...authProviders({
          api: {
            listDevices: () => Promise.resolve(ok([PIXEL, DESKTOP])),
            signOutAllDevices: () => Promise.resolve(ok({})),
            hasSession: () => Promise.resolve(ok(true)),
          },
        }),
        provideRouter([{ path: '**', children: [] }]),
        provideSignedOutRedirect(),
      ],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/settings');
    await TestBed.inject(SessionStore).check();
    TestBed.tick();
    const fixture = TestBed.createComponent(DeviceSettings);
    await untilTextsLoaded(fixture, 'h3');

    byTestId(fixture.nativeElement as HTMLElement, 'sign-out-all')[0]?.click();
    await fixture.whenStable();
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));

    expect(router.url).toBe('/login');
  });
});
