import type { DateFormat, FormatSettings, TimeFormat } from '@taube-bot/shared/contracts';
import { format } from 'date-fns';
import { assertNever } from '../assert-never';
import { DATE_LOCALES, type DateInput } from './locale';
import { inDisplayZone } from './time-zone';

// date-fns patterns: `P` and `p` are the short date and time of the locale.
const LOCALE_DATE = 'P';
const LOCALE_TIME = 'p';
const TIME_24H = 'HH:mm';
const TIME_12H = 'h:mm a';

function datePattern(dateFormat: DateFormat): string {
  return dateFormat === 'locale' ? LOCALE_DATE : dateFormat;
}

function timePattern(timeFormat: TimeFormat): string {
  switch (timeFormat) {
    case 'locale':
      return LOCALE_TIME;
    case '24h':
      return TIME_24H;
    case '12h':
      return TIME_12H;
    default:
      return assertNever(timeFormat);
  }
}

function formatPattern(value: DateInput, settings: FormatSettings, pattern: string): string {
  const locale = DATE_LOCALES[settings.language];
  return format(inDisplayZone(value, settings), pattern, { locale });
}

/** Date in the display time zone and the chosen date format (spec §11.3, E74). */
export function formatDate(value: DateInput, settings: FormatSettings): string {
  return formatPattern(value, settings, datePattern(settings.dateFormat));
}

/** Time of day in the display time zone and the chosen time format. */
export function formatTime(value: DateInput, settings: FormatSettings): string {
  return formatPattern(value, settings, timePattern(settings.timeFormat));
}

/** Date and time, separated by a space. */
export function formatDateTime(value: DateInput, settings: FormatSettings): string {
  const pattern = `${datePattern(settings.dateFormat)} ${timePattern(settings.timeFormat)}`;
  return formatPattern(value, settings, pattern);
}
