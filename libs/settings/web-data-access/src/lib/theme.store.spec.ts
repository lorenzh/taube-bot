import { TestBed } from '@angular/core/testing';
import { DEVICE_SETTINGS_KEY } from './device-settings.constants';
import { ThemeStore } from './theme.store';

/** A stand-in for the device's colour scheme that tests can switch. */
function fakeColorScheme(dark: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches: dark,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  };
  vi.stubGlobal('matchMedia', () => query);
  return {
    switchTo(next: boolean) {
      query.matches = next;
      listeners.forEach((listener) => listener());
    },
  };
}

const root = () => document.documentElement;

function createStore() {
  const store = TestBed.inject(ThemeStore);
  TestBed.tick();
  return store;
}

describe('ThemeStore', () => {
  beforeEach(() => {
    localStorage.clear();
    root().classList.remove('dark');
  });

  afterEach(() => vi.unstubAllGlobals());

  it('§11.3: starts with the stored design', () => {
    fakeColorScheme(false);
    localStorage.setItem(DEVICE_SETTINGS_KEY, '{"theme":"dark"}');

    const store = createStore();

    expect(store.theme()).toBe('dark');
    expect(root().classList.contains('dark')).toBe(true);
  });

  it('§11.3: a chosen design applies at once and is stored on this device', () => {
    fakeColorScheme(false);
    const store = createStore();

    store.setTheme('dark');
    TestBed.tick();

    expect(root().classList.contains('dark')).toBe(true);
    expect(JSON.parse(localStorage.getItem(DEVICE_SETTINGS_KEY) ?? '')).toMatchObject({
      theme: 'dark',
    });
  });

  it('§11.3: a chosen design keeps the stored language', () => {
    fakeColorScheme(false);
    localStorage.setItem(DEVICE_SETTINGS_KEY, '{"theme":"system","language":"en"}');
    const store = createStore();

    store.setTheme('dark');

    expect(JSON.parse(localStorage.getItem(DEVICE_SETTINGS_KEY) ?? '')).toMatchObject({
      theme: 'dark',
      language: 'en',
    });
  });

  it('§11.3: Hell stays light on a dark device', () => {
    fakeColorScheme(true);
    const store = createStore();

    store.setTheme('light');
    TestBed.tick();

    expect(root().classList.contains('dark')).toBe(false);
  });

  it('§11.3: System follows a change of the device scheme', () => {
    const scheme = fakeColorScheme(false);
    createStore();

    scheme.switchTo(true);
    TestBed.tick();

    expect(root().classList.contains('dark')).toBe(true);
  });
});
