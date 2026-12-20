import { describe, expect, it } from 'bun:test';
import { DEFAULT_FORMAT_PREFERENCES, type FormatSettings } from '@taube-bot/shared/contracts';
import { formatNumber } from './number';

const NO_BREAK_SPACE = '\u00a0';

const settings = (overrides: Partial<FormatSettings> = {}): FormatSettings => ({
  ...DEFAULT_FORMAT_PREFERENCES,
  serverTimeZone: 'Europe/Berlin',
  ...overrides,
});

describe('§10.4, E74: formatNumber', () => {
  it('formats by language: German', () => {
    expect(formatNumber(1234.5, settings())).toBe('1.234,5');
  });

  it('formats by language: English', () => {
    expect(formatNumber(1234.5, settings({ language: 'en' }))).toBe('1,234.5');
  });

  it('formats as 1.234,5', () => {
    expect(formatNumber(1234.5, settings({ language: 'en', numberFormat: '1.234,5' }))).toBe(
      '1.234,5',
    );
  });

  it('formats as 1,234.5', () => {
    expect(formatNumber(1234.5, settings({ numberFormat: '1,234.5' }))).toBe('1,234.5');
  });

  it('formats as 1 234,5 with a space that does not break the line', () => {
    expect(formatNumber(1234.5, settings({ numberFormat: '1 234,5' }))).toBe(
      `1${NO_BREAK_SPACE}234,5`,
    );
  });

  it('keeps the separators of the chosen format for millions and negative numbers', () => {
    expect(formatNumber(-1234567.25, settings({ numberFormat: '1.234,5' }))).toBe('-1.234.567,25');
  });

  it('passes digit options on, e.g. a memory size of 1.5 GB', () => {
    const options = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
    expect(formatNumber(1.5, settings(), options)).toBe('1,5');
    expect(formatNumber(3, settings({ numberFormat: '1,234.5' }), options)).toBe('3.0');
  });
});
