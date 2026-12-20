import { describe, expect, it } from 'bun:test';
import { DEFAULT_FORMAT_PREFERENCES, type FormatSettings } from '@taube-bot/shared/contracts';
import { formatRelative } from './relative';

const NOW = new Date('2026-07-14T12:00:00Z');

const settings = (overrides: Partial<FormatSettings> = {}): FormatSettings => ({
  ...DEFAULT_FORMAT_PREFERENCES,
  serverTimeZone: 'Europe/Berlin',
  ...overrides,
});

describe('§10.4, E74: formatRelative for chat and sub-agent lists', () => {
  it('shows minutes ago in German', () => {
    expect(formatRelative('2026-07-14T11:55:00Z', settings(), NOW)).toBe('vor 5 Min.');
  });

  it('shows minutes ago in English', () => {
    expect(formatRelative('2026-07-14T11:55:00Z', settings({ language: 'en' }), NOW)).toBe(
      '5 min. ago',
    );
  });

  it('shows seconds for an event under a minute ago', () => {
    expect(formatRelative('2026-07-14T11:59:30Z', settings(), NOW)).toBe('vor 30 Sek.');
  });

  it('shows hours for an event earlier today', () => {
    expect(formatRelative('2026-07-14T09:00:00Z', settings({ language: 'en' }), NOW)).toBe(
      '3 hr. ago',
    );
  });

  it('shows days for an event this week', () => {
    expect(formatRelative('2026-07-11T12:00:00Z', settings(), NOW)).toBe('vor 3 Tagen');
  });

  it('shows the time until a future event, e.g. the next routine run', () => {
    expect(formatRelative('2026-07-14T14:00:00Z', settings({ language: 'en' }), NOW)).toBe(
      'in 2 hr.',
    );
  });
});
