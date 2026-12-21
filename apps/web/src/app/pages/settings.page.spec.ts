import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { LanguageStore } from '@taube-bot/settings/web-data-access';
import { provideI18n } from '@taube-bot/shared/i18n';
import SettingsPage from './settings.page';

async function render() {
  const fixture = TestBed.createComponent(SettingsPage);
  await fixture.whenStable();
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
      providers: [provideI18n(), provideHttpClient(), provideHttpClientTesting()],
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

    expect(element.querySelector('h2')?.textContent).toBe('Settings');
    expect(element.querySelector('#settings-device')?.textContent?.trim()).toBe('This device');
    expect(row('Language')?.textContent).toContain('English');
    expect(document.documentElement.lang).toBe('en');
  });

  it('§10.4, §11.3: the design options follow the language', async () => {
    const { fixture, row } = await render();
    TestBed.inject(LanguageStore).setLanguage('en');
    await fixture.whenStable();

    row('Theme')?.click();
    await fixture.whenStable();
    const options = [...document.querySelectorAll<HTMLElement>('[role="radio"]')];

    expect(
      options.map((option) => option.querySelector('[data-label]')?.textContent?.trim()),
    ).toEqual(['System', 'Light', 'Dark']);
    expect(options[2]?.textContent).toContain('Always dark colours');
  });
});
