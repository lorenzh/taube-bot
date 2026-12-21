import { TZDate } from '@date-fns/tz';
import type { FormatSettings, TimeZone } from '@taube-bot/shared/contracts';
import type { DateInput } from './locale';

/**
 * IANA zone of this runtime: the device in the app, the host on the server
 * (default server zone on first start, spec §11.3).
 */
export function getSystemTimeZone(): TimeZone {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * The IANA zones the picker of the display time zone offers: what the runtime lists, plus
 * `UTC`, which Chrome leaves out. Aliases a host may report (`Etc/UTC`) stay valid input but
 * are not offered.
 */
export function listTimeZones(): readonly TimeZone[] {
  const zones = Intl.supportedValuesOf('timeZone');
  return zones.includes('UTC') ? zones : ['UTC', ...zones];
}

/** IANA zone the formatters use, e.g. for a label next to a routine time (spec §7). */
export function resolveDisplayZone(settings: FormatSettings): TimeZone {
  switch (settings.displayTimeZone) {
    case 'device':
      return getSystemTimeZone();
    case 'server':
      return settings.serverTimeZone;
    default:
      return settings.displayTimeZone;
  }
}

/** The moment as seen in the display time zone. */
export function inDisplayZone(value: DateInput, settings: FormatSettings): Date {
  return new TZDate(new Date(value), resolveDisplayZone(settings));
}

/** The next occurrence of a daily wall-clock time in the specified zone. */
export function nextDailyTime(now: Date, zone: string, hour: number, minute: number): Date {
  const next = new TZDate(now, zone);
  next.setHours(hour, minute, 0, 0);
  if (next <= now) {
    next.setDate(next.getDate() + 1);
    next.setHours(hour, minute, 0, 0);
  }
  return new Date(next.getTime());
}
