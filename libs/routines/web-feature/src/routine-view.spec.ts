import { describe, it, expect } from 'vitest';
import { DEFAULT_FORMAT_PREFERENCES, type FormatSettings } from '@taube-bot/shared/contracts';
import { historyTime, scheduleTime, statusLabel } from './routine-view';

const settings: FormatSettings = {
  ...DEFAULT_FORMAT_PREFERENCES,
  language: 'de',
  dateFormat: 'yyyy-MM-dd',
  timeFormat: '24h',
  displayTimeZone: 'UTC',
  serverTimeZone: 'UTC',
};
describe('§7: routine times', () => {
  it('shows planning in the server zone across the daylight saving change', () => {
    expect(scheduleTime('2026-03-29T00:30:00Z', 'Europe/Berlin', settings)).toBe(
      '2026-03-29 01:30',
    );
    expect(scheduleTime('2026-03-29T01:30:00Z', 'Europe/Berlin', settings)).toBe(
      '2026-03-29 03:30',
    );
    expect(scheduleTime(null, 'Europe/Berlin', settings)).toBe('—');
  });
  it('shows history in the display zone and resolves the server preference', () => {
    const at = '2026-03-29T01:30:00Z';
    expect(historyTime(at, 'Europe/Berlin', settings)).toBe('2026-03-29 01:30');
    expect(historyTime(at, 'Europe/Berlin', { ...settings, displayTimeZone: 'server' })).toBe(
      '2026-03-29 03:30',
    );
  });
  it('only uses known translation keys for statuses', () => {
    expect(statusLabel('skipped')).toBe('routines.status.skipped');
    expect(statusLabel('unsupported')).toBe('routines.status.unknown');
  });
});
