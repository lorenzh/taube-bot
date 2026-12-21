import { TestBed } from '@angular/core/testing';
import { DEVICE_SETTINGS_KEY } from './device-settings.constants';
import { DeviceSettingsStore } from './device-settings.store';

const stored = () => JSON.parse(localStorage.getItem(DEVICE_SETTINGS_KEY) ?? '') as unknown;

describe('DeviceSettingsStore', () => {
  beforeEach(() => localStorage.clear());

  it('§11.3: a change keeps what another tab stored in the meantime', () => {
    const store = TestBed.inject(DeviceSettingsStore);
    // Another tab of the app chooses English after this one has started.
    localStorage.setItem(DEVICE_SETTINGS_KEY, '{"theme":"system","language":"en"}');

    store.update({ theme: 'dark' });

    expect(stored()).toEqual({ theme: 'dark', language: 'en' });
    expect(store.settings()).toEqual({ theme: 'dark', language: 'en' });
  });
});
