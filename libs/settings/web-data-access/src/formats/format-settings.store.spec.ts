import { TestBed } from '@angular/core/testing';
import { formatDateTime, formatNumber } from '@taube-bot/shared/util';
import { DEVICE_SETTINGS_KEY } from '../lib/device-settings.constants';
import { FormatSettingsStore } from './format-settings.store';

describe('FormatSettingsStore', () => {
  beforeEach(() => localStorage.clear());

  it('§11.3, E74: hands the formats of this device to the format functions', () => {
    localStorage.setItem(
      DEVICE_SETTINGS_KEY,
      JSON.stringify({
        language: 'en',
        displayTimeZone: 'Asia/Tokyo',
        dateFormat: 'dd.MM.yyyy',
        timeFormat: '12h',
        numberFormat: '1 234,5',
      }),
    );
    const { settings } = TestBed.inject(FormatSettingsStore);

    expect(formatDateTime('2026-12-21T09:30:00Z', settings())).toBe('21.12.2026 6:30 PM');
    expect(formatNumber(1234.5, settings())).toBe('1\u00a0234,5');
  });
});
