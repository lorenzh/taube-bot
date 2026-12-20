import { TZDate } from '@date-fns/tz';
import type { FormatSettings } from '@taube-bot/shared/contracts';
import type { DateInput } from './locale';

/**
 * The moment as seen in the display time zone. `device` keeps a plain Date,
 * which date-fns formats in the zone of the runtime.
 */
export function inDisplayZone(value: DateInput, settings: FormatSettings): Date {
  const date = new Date(value);
  switch (settings.displayTimeZone) {
    case 'device':
      return date;
    case 'server':
      return new TZDate(date, settings.serverTimeZone);
    default:
      return new TZDate(date, settings.displayTimeZone);
  }
}
