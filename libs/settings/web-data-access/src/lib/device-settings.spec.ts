import { DEFAULT_DEVICE_SETTINGS, parseDeviceSettings } from './device-settings';

describe('parseDeviceSettings', () => {
  it('§11.3: reads every stored setting of this device', () => {
    const stored = {
      pushTopics: { ...DEFAULT_DEVICE_SETTINGS.pushTopics, routines: false },
      theme: 'dark',
      language: 'en',
      displayTimeZone: 'Europe/Berlin',
      dateFormat: 'yyyy-MM-dd',
      timeFormat: '12h',
      numberFormat: '1 234,5',
      toolCallsCollapsed: false,
      enterSends: false,
    };

    expect(parseDeviceSettings(JSON.stringify(stored))).toEqual(stored);
  });

  it('§11.3, E74: the defaults are System, German, "like the server" and "by language"', () => {
    expect(parseDeviceSettings(null)).toEqual({
      pushTopics: { finished: true, routines: true, approvals: true, logins: true, errors: true },
      theme: 'system',
      language: 'de',
      displayTimeZone: 'server',
      dateFormat: 'locale',
      timeFormat: 'locale',
      numberFormat: 'locale',
      toolCallsCollapsed: true,
      enterSends: true,
    });
  });

  it('§11.3: a stored state from before the formats keeps what it has', () => {
    expect(parseDeviceSettings('{"theme":"dark","language":"en"}')).toEqual({
      ...DEFAULT_DEVICE_SETTINGS,
      theme: 'dark',
      language: 'en',
    });
  });

  it.each([
    ['an unknown language', { language: 'fr' }, { language: 'de' }],
    ['an unknown design', { theme: 'blue' }, { theme: 'system' }],
    ['an unknown time zone', { displayTimeZone: 'Mars/Base' }, { displayTimeZone: 'server' }],
    ['an unknown date format', { dateFormat: 'dd-MM' }, { dateFormat: 'locale' }],
    ['an unknown time format', { timeFormat: '36h' }, { timeFormat: 'locale' }],
    ['an unknown number format', { numberFormat: '1_234' }, { numberFormat: 'locale' }],
    ['a switch that is no boolean', { enterSends: 'yes' }, { enterSends: true }],
  ])('§11.3: %s falls back on its own and keeps the rest', (_name, stored, fallback) => {
    const raw = JSON.stringify({ theme: 'light', language: 'en', ...stored });

    expect(parseDeviceSettings(raw)).toEqual({
      ...DEFAULT_DEVICE_SETTINGS,
      theme: 'light',
      language: 'en',
      ...fallback,
    });
  });

  it.each(['not json', '[]', '"dark"', 'null'])(
    '§11.3: falls back to the defaults for an invalid or foreign stored value %s',
    (raw) => {
      expect(parseDeviceSettings(raw)).toEqual(DEFAULT_DEVICE_SETTINGS);
    },
  );
});
