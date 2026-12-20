import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { DEFAULT_FORMAT_PREFERENCES, type FormatSettings } from '@taube-bot/shared/contracts';
import { formatDate, formatDateTime, formatTime } from './date-time';
import { getSystemTimeZone, resolveDisplayZone } from './time-zone';

// 2026-07-14 12:05 UTC is 14:05 in Berlin (CEST) and 08:05 in New York (EDT).
const SUMMER = '2026-07-14T12:05:00Z';

const settings = (overrides: Partial<FormatSettings> = {}): FormatSettings => ({
  ...DEFAULT_FORMAT_PREFERENCES,
  serverTimeZone: 'Europe/Berlin',
  ...overrides,
});

describe('§10.4, E74: formatDate', () => {
  it('formats by language: German', () => {
    expect(formatDate(SUMMER, settings())).toBe('14.07.2026');
  });

  it('formats by language: English', () => {
    expect(formatDate(SUMMER, settings({ language: 'en' }))).toBe('07/14/2026');
  });

  it('formats as dd.MM.yyyy', () => {
    expect(formatDate(SUMMER, settings({ language: 'en', dateFormat: 'dd.MM.yyyy' }))).toBe(
      '14.07.2026',
    );
  });

  it('formats as yyyy-MM-dd', () => {
    expect(formatDate(SUMMER, settings({ dateFormat: 'yyyy-MM-dd' }))).toBe('2026-07-14');
  });

  it('formats as MM/dd/yyyy', () => {
    expect(formatDate(SUMMER, settings({ dateFormat: 'MM/dd/yyyy' }))).toBe('07/14/2026');
  });

  it('accepts a Date as well as an ISO string', () => {
    expect(formatDate(new Date(SUMMER), settings())).toBe('14.07.2026');
  });
});

describe('§10.4, E74: formatTime', () => {
  it('formats by language: German', () => {
    expect(formatTime(SUMMER, settings())).toBe('14:05');
  });

  it('formats by language: English', () => {
    expect(formatTime(SUMMER, settings({ language: 'en' }))).toBe('2:05 PM');
  });

  it('formats as 24 h', () => {
    expect(formatTime(SUMMER, settings({ language: 'en', timeFormat: '24h' }))).toBe('14:05');
  });

  it('formats as 12 h with the day period of the language', () => {
    expect(formatTime(SUMMER, settings({ timeFormat: '12h' }))).toBe('2:05 nachm.');
    expect(formatTime(SUMMER, settings({ language: 'en', timeFormat: '12h' }))).toBe('2:05 PM');
  });
});

describe('§10.4, E74: formatDateTime', () => {
  it('joins date and time by language', () => {
    expect(formatDateTime(SUMMER, settings())).toBe('14.07.2026 14:05');
    expect(formatDateTime(SUMMER, settings({ language: 'en' }))).toBe('07/14/2026 2:05 PM');
  });

  it('joins the chosen date and time formats', () => {
    const chosen = settings({ language: 'en', dateFormat: 'yyyy-MM-dd', timeFormat: '12h' });
    expect(formatDateTime(SUMMER, chosen)).toBe('2026-07-14 2:05 PM');
  });
});

describe('§11.3, E74: display time zone', () => {
  const originalZone = process.env['TZ'];
  beforeEach(() => {
    process.env['TZ'] = 'Asia/Tokyo';
  });
  afterEach(() => {
    if (originalZone === undefined) delete process.env['TZ'];
    else process.env['TZ'] = originalZone;
  });

  it('shows times in the server time zone by default', () => {
    expect(formatTime(SUMMER, settings())).toBe('14:05');
  });

  it('shows times in the time zone of this device', () => {
    expect(formatTime(SUMMER, settings({ displayTimeZone: 'device' }))).toBe('21:05');
  });

  it('shows times in a fixed zone', () => {
    expect(formatTime(SUMMER, settings({ displayTimeZone: 'America/New_York' }))).toBe('08:05');
  });

  it('names the zone of this device, e.g. as default server zone on first start', () => {
    expect(getSystemTimeZone()).toBe('Asia/Tokyo');
  });

  it('names the display zone for a label next to a time', () => {
    expect(resolveDisplayZone(settings())).toBe('Europe/Berlin');
    expect(resolveDisplayZone(settings({ displayTimeZone: 'device' }))).toBe('Asia/Tokyo');
    expect(resolveDisplayZone(settings({ displayTimeZone: 'America/New_York' }))).toBe(
      'America/New_York',
    );
  });

  it('shows the date of the display zone when it differs from UTC', () => {
    const lateEvening = '2026-07-14T22:30:00Z';
    expect(formatDateTime(lateEvening, settings())).toBe('15.07.2026 00:30');
  });
});

describe('§11.3, E74: daylight saving time in Europe/Berlin', () => {
  it('moves from CET to CEST on the last Sunday of March', () => {
    expect(formatTime('2026-03-29T00:30:00Z', settings())).toBe('01:30');
    expect(formatTime('2026-03-29T01:30:00Z', settings())).toBe('03:30');
  });

  it('moves from CEST back to CET on the last Sunday of October', () => {
    expect(formatTime('2026-10-25T00:30:00Z', settings())).toBe('02:30');
    expect(formatTime('2026-10-25T01:30:00Z', settings())).toBe('02:30');
  });
});
