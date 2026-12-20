import { describe, expect, it } from 'bun:test';
import {
  DEFAULT_FORMAT_PREFERENCES,
  FormatPreferences,
  FormatSettings,
  TimeZone,
} from './format-settings';

describe('§11.3: device settings "Language and formats"', () => {
  it('defaults to German, the server time zone and formats by language (E74)', () => {
    expect(FormatPreferences.parse(DEFAULT_FORMAT_PREFERENCES)).toEqual({
      language: 'de',
      displayTimeZone: 'server',
      dateFormat: 'locale',
      timeFormat: 'locale',
      numberFormat: 'locale',
    });
  });

  it('accepts a fixed IANA zone as display time zone', () => {
    const preferences = { ...DEFAULT_FORMAT_PREFERENCES, displayTimeZone: 'America/New_York' };
    expect(FormatPreferences.safeParse(preferences).success).toBe(true);
  });

  it.each(['Etc/UTC', 'UTC', 'Asia/Calcutta', 'Europe/Kiev'])(
    'accepts %s as server time zone, as a Linux host may report it',
    (zone) => {
      expect(TimeZone.safeParse(zone).success).toBe(true);
    },
  );

  it('rejects a stored display time zone that is no IANA zone', () => {
    const preferences = { ...DEFAULT_FORMAT_PREFERENCES, displayTimeZone: 'Mars/Olympus' };
    expect(FormatPreferences.safeParse(preferences).success).toBe(false);
  });

  it('needs the server time zone to format', () => {
    expect(FormatSettings.safeParse(DEFAULT_FORMAT_PREFERENCES).success).toBe(false);
    const settings = { ...DEFAULT_FORMAT_PREFERENCES, serverTimeZone: 'Europe/Berlin' };
    expect(FormatSettings.safeParse(settings).success).toBe(true);
  });
});
