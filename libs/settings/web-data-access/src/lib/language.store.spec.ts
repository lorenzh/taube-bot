import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { provideI18n } from '@taube-bot/shared/i18n';
import { DEVICE_SETTINGS_KEY } from './device-settings.constants';
import { LanguageStore } from './language.store';

const root = () => document.documentElement;
const stored = () => JSON.parse(localStorage.getItem(DEVICE_SETTINGS_KEY) ?? '') as unknown;

describe('LanguageStore', () => {
  beforeEach(() => {
    localStorage.clear();
    root().lang = 'de';
    TestBed.configureTestingModule({ providers: [provideI18n()] });
  });

  it('§11.3: starts in German when nothing is stored', () => {
    const store = TestBed.inject(LanguageStore);

    expect(store.language()).toBe('de');
    expect(TestBed.inject(TranslocoService).getActiveLang()).toBe('de');
  });

  it('§11.3: starts with the stored language', () => {
    localStorage.setItem(DEVICE_SETTINGS_KEY, '{"theme":"dark","language":"en"}');

    const store = TestBed.inject(LanguageStore);

    expect(store.language()).toBe('en');
    expect(TestBed.inject(TranslocoService).getActiveLang()).toBe('en');
    expect(root().lang).toBe('en');
  });

  it('§11.3: a chosen language applies at once and is stored with the other settings', () => {
    localStorage.setItem(DEVICE_SETTINGS_KEY, '{"theme":"dark"}');
    const store = TestBed.inject(LanguageStore);

    store.setLanguage('en');

    expect(TestBed.inject(TranslocoService).getActiveLang()).toBe('en');
    expect(root().lang).toBe('en');
    expect(stored()).toEqual({ theme: 'dark', language: 'en' });
  });
});
