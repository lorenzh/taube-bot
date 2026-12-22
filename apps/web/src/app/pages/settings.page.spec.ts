import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { LanguageStore } from '@taube-bot/settings/web-data-access';
import {
  SETTINGS_LIVE_TEST_HOOKS,
  SETTINGS_SESSION_CHECK,
} from '@taube-bot/settings/web-data-access/server';
import { provideI18n } from '@taube-bot/shared/i18n';
import SettingsPage from './settings.page';

async function render(area?: string) {
  const fixture = TestBed.createComponent(SettingsPage);
  if (area !== undefined) fixture.componentRef.setInput('area', area);
  // The texts of the `settings` scope arrive through a dynamic import, which `whenStable` does
  // not wait for; the heading is the first of them.
  await vi.waitFor(async () => {
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('h2')?.textContent).toBeTruthy();
  });
  const element = fixture.nativeElement as HTMLElement;
  const row = (label: string) =>
    [...element.querySelectorAll('button')].find((button) =>
      button.textContent?.trim().startsWith(label),
    );
  return { fixture, element, row };
}

describe('SettingsPage', () => {
  beforeEach(() => {
    localStorage.clear();
    // jsdom has no matchMedia; the design store asks it for the device's colour scheme.
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        // The live connection of the server area: no real socket in jsdom.
        { provide: SETTINGS_SESSION_CHECK, useValue: () => Promise.resolve(true) },
        {
          provide: SETTINGS_LIVE_TEST_HOOKS,
          useValue: {
            timers: { set: () => 1, clear: () => undefined },
            createSocket: () => ({ close: () => undefined }),
          },
        },
      ],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.querySelectorAll('.cdk-overlay-container').forEach((el) => el.remove());
  });

  it('§11.3: shows the design and the language of this device, in German at first', async () => {
    const { element, row } = await render();

    expect(element.querySelector('h2')?.textContent).toBe('Einstellungen');
    expect(row('Design')?.textContent).toContain('System');
    expect(row('Sprache')?.textContent).toContain('Deutsch');
  });

  it('§10.4, §11.3: choosing English switches every text at once, without a reload', async () => {
    const { fixture, element, row } = await render();

    row('Sprache')?.click();
    await fixture.whenStable();
    const english = [...document.querySelectorAll<HTMLElement>('[role="radio"]')].find((option) =>
      option.textContent?.includes('English'),
    );
    english?.click();
    await fixture.whenStable();

    // The English texts of the `settings` scope arrive through a dynamic import.
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(element.querySelector('h2')?.textContent).toBe('Settings');
    });
    expect(element.querySelector('#settings-device')?.textContent?.trim()).toBe('This device');
    expect(element.querySelector('[role="tab"]')?.textContent?.trim()).toBe('This device');
    expect(row('Language')?.textContent).toContain('English');
    expect(document.documentElement.lang).toBe('en');
  });

  it('§10.4, §11.3: the design options follow the language', async () => {
    const { fixture, row } = await render();
    TestBed.inject(LanguageStore).setLanguage('en');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(row('Theme')).toBeDefined();
    });

    row('Theme')?.click();
    await fixture.whenStable();
    const options = [...document.querySelectorAll<HTMLElement>('[role="radio"]')];

    expect(
      options.map((option) => option.querySelector('[data-label]')?.textContent?.trim()),
    ).toEqual(['System', 'Light', 'Dark']);
    expect(options[2]?.textContent).toContain('Always dark colours');
  });

  it('E73, E75: the areas are tabs; "This device" is open at first and an unknown area falls back to it', async () => {
    const { element } = await render('nonsense');

    const tabs = [...element.querySelectorAll('[role="tab"]')];
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual(['Dieses Gerät', 'Server']);
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');
    expect(element.querySelector('ta-this-device-settings')).not.toBeNull();
    expect(element.querySelector('ta-server-settings')).toBeNull();
  });

  it('E73: the area server shows the server settings and the account sections', async () => {
    const { fixture, element } = await render('server');
    await fixture.whenStable();

    expect(element.querySelector('ta-this-device-settings')).toBeNull();
    expect(element.querySelector('ta-server-settings')).not.toBeNull();
    expect(element.querySelector('ta-passkey-settings')).not.toBeNull();
    expect(element.querySelector('ta-device-settings')).not.toBeNull();
  });

  it('§11.3: groups the server destinations in one named navigation landmark', async () => {
    const { element } = await render('server');
    const navigation = element.querySelector('nav[aria-label="Server"]');
    expect(
      [...(navigation?.querySelectorAll('a') ?? [])].map((link) => link.getAttribute('href')),
    ).toEqual([
      '/memory',
      '/memory/settings',
      '/skills',
      '/logins',
      '/routines',
      '/vault',
      '/audit',
    ]);
  });

  it('E73: a tap on a tab puts the area into the address, so the back button leaves it', async () => {
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const { element } = await render();

    (element.querySelector('[data-testid="tab-server"]') as HTMLElement).click();

    expect(navigate).toHaveBeenCalledWith([], {
      queryParams: { area: 'server' },
      replaceUrl: true,
    });
  });
});
