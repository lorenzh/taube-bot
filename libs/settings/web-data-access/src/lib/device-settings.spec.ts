import { parseDeviceSettings } from './device-settings';

describe('parseDeviceSettings', () => {
  it('§11.3: reads the stored design and language', () => {
    expect(parseDeviceSettings('{"theme":"dark","language":"en"}')).toEqual({
      theme: 'dark',
      language: 'en',
    });
  });

  it('§11.3: falls back to System and German when nothing is stored', () => {
    expect(parseDeviceSettings(null)).toEqual({ theme: 'system', language: 'de' });
  });

  it('§11.3: a stored state from before the language setting keeps its design', () => {
    expect(parseDeviceSettings('{"theme":"dark"}')).toEqual({ theme: 'dark', language: 'de' });
  });

  it('§11.3: an invalid language falls back to German and keeps the design', () => {
    expect(parseDeviceSettings('{"theme":"light","language":"fr"}')).toEqual({
      theme: 'light',
      language: 'de',
    });
  });

  it('§11.3: an invalid design falls back to System and keeps the language', () => {
    expect(parseDeviceSettings('{"theme":"blue","language":"en"}')).toEqual({
      theme: 'system',
      language: 'en',
    });
  });

  it.each(['not json', '{"theme":"blue"}', '[]'])(
    '§11.3: falls back to the defaults for an invalid or foreign stored value %s',
    (raw) => {
      expect(parseDeviceSettings(raw)).toEqual({ theme: 'system', language: 'de' });
    },
  );
});
