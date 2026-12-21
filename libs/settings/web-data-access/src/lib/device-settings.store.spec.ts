import { TestBed } from '@angular/core/testing';
import { DEFAULT_DEVICE_SETTINGS } from './device-settings';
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

    expect(stored()).toEqual({ ...DEFAULT_DEVICE_SETTINGS, theme: 'dark', language: 'en' });
    expect(store.settings()).toEqual({ ...DEFAULT_DEVICE_SETTINGS, theme: 'dark', language: 'en' });
  });

  it('§11.3: a state stored under another version of the key is not read', () => {
    localStorage.setItem('taube-bot.device.v0', '{"theme":"dark","language":"en"}');
    localStorage.setItem('taube-bot.device.v2', '{"theme":"dark","language":"en"}');

    expect(TestBed.inject(DeviceSettingsStore).settings()).toEqual(DEFAULT_DEVICE_SETTINGS);
  });

  it('§11.3: stores the settings of the chat and of the formats', () => {
    const store = TestBed.inject(DeviceSettingsStore);

    store.update({ enterSends: false, toolCallsCollapsed: false, timeFormat: '24h' });

    expect(stored()).toMatchObject({
      enterSends: false,
      toolCallsCollapsed: false,
      timeFormat: '24h',
    });
  });
});
