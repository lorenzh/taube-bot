import type { FormatSettings } from '@taube-bot/shared/contracts';
import {
  differenceInDays,
  differenceInHours,
  differenceInMinutes,
  differenceInMonths,
  differenceInSeconds,
  differenceInWeeks,
  differenceInYears,
} from 'date-fns';
import { cachedFormatter } from './formatter-cache';
import type { DateInput } from './locale';

type Difference = (later: Date, earlier: Date) => number;

// Largest unit first; the first one with a whole, non-zero amount wins.
const UNITS: readonly (readonly [Intl.RelativeTimeFormatUnit, Difference])[] = [
  ['year', differenceInYears],
  ['month', differenceInMonths],
  ['week', differenceInWeeks],
  ['day', differenceInDays],
  ['hour', differenceInHours],
  ['minute', differenceInMinutes],
];

function largestUnit(date: Date, now: Date): [number, Intl.RelativeTimeFormatUnit] {
  for (const [unit, difference] of UNITS) {
    const amount = difference(date, now);
    if (amount !== 0) return [amount, unit];
  }
  return [differenceInSeconds(date, now), 'second'];
}

/**
 * Distance to now in the largest whole unit, e.g. "vor 5 Min." or "5 min. ago"
 * (chat and sub-agent lists). A time in the future reads "in 2 Std.".
 */
export function formatRelative(
  value: DateInput,
  settings: FormatSettings,
  now: Date = new Date(),
): string {
  const [amount, unit] = largestUnit(new Date(value), now);
  const formatter = cachedFormatter(
    `relative|${settings.language}`,
    () => new Intl.RelativeTimeFormat(settings.language, { style: 'short', numeric: 'auto' }),
  );
  return formatter.format(amount, unit);
}
