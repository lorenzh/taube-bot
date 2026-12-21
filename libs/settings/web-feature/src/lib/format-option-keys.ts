import type { DateFormat, NumberFormat, TimeFormat } from '@taube-bot/shared/contracts';

// Format values such as `dd.MM.yyyy` hold dots, so they cannot be translation keys; each maps
// to a key of `settings.dateFormat.*`, `settings.timeFormat.*` and `settings.numberFormat.*`.

export const DATE_FORMAT_KEY: Readonly<Record<DateFormat, string>> = {
  locale: 'locale',
  'dd.MM.yyyy': 'dmy',
  'yyyy-MM-dd': 'ymd',
  'MM/dd/yyyy': 'mdy',
};

export const TIME_FORMAT_KEY: Readonly<Record<TimeFormat, string>> = {
  locale: 'locale',
  '24h': 'h24',
  '12h': 'h12',
};

export const NUMBER_FORMAT_KEY: Readonly<Record<NumberFormat, string>> = {
  locale: 'locale',
  '1.234,5': 'dotComma',
  '1,234.5': 'commaDot',
  '1 234,5': 'spaceComma',
};
