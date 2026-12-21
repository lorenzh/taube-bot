import * as z from 'zod';
import { isTimeZone } from './time-zone';

// Device settings "Language and formats" (spec §11.3, E74). Each choice defaults
// to `locale`, which follows the chosen language.

/** Languages of the interface. */
export const LANGUAGES = ['de', 'en'] as const;
export const Language = z.enum(LANGUAGES);
export type Language = z.infer<typeof Language>;

/** An IANA time zone name that this runtime knows, e.g. `Europe/Berlin` or `Etc/UTC`. */
export const TimeZone = z.string().refine(isTimeZone, 'Unknown time zone');
export type TimeZone = z.infer<typeof TimeZone>;

/** Display time zone: like the server, like this device, or a fixed IANA zone. */
export const DisplayTimeZone = z.union([z.enum(['server', 'device']), TimeZone]);
export type DisplayTimeZone = z.infer<typeof DisplayTimeZone>;

export const DATE_FORMATS = ['locale', 'dd.MM.yyyy', 'yyyy-MM-dd', 'MM/dd/yyyy'] as const;
export const DateFormat = z.enum(DATE_FORMATS);
export type DateFormat = z.infer<typeof DateFormat>;

export const TIME_FORMATS = ['locale', '24h', '12h'] as const;
export const TimeFormat = z.enum(TIME_FORMATS);
export type TimeFormat = z.infer<typeof TimeFormat>;

export const NUMBER_FORMATS = ['locale', '1.234,5', '1,234.5', '1 234,5'] as const;
export const NumberFormat = z.enum(NUMBER_FORMATS);
export type NumberFormat = z.infer<typeof NumberFormat>;

/** The part a device stores and sends with its push subscription (spec §11.3, §11.6). */
export const FormatPreferences = z.object({
  language: Language,
  displayTimeZone: DisplayTimeZone,
  dateFormat: DateFormat,
  timeFormat: TimeFormat,
  numberFormat: NumberFormat,
});
export type FormatPreferences = z.infer<typeof FormatPreferences>;

export const DEFAULT_FORMAT_PREFERENCES: FormatPreferences = {
  language: 'de',
  displayTimeZone: 'server',
  dateFormat: 'locale',
  timeFormat: 'locale',
  numberFormat: 'locale',
};

/** Everything the format functions need: the device preferences plus the server time zone. */
export const FormatSettings = FormatPreferences.extend({ serverTimeZone: TimeZone });
export type FormatSettings = z.infer<typeof FormatSettings>;
