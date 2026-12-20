import type { Language } from '@taube-bot/shared/contracts';
import type { Locale } from 'date-fns';
import { de, enUS } from 'date-fns/locale';

/** date-fns locale per interface language; `en` uses US conventions. */
export const DATE_LOCALES: Record<Language, Locale> = { de, en: enUS };

/** A value from the API (UTC ISO 8601 string) or a Date. */
export type DateInput = string | Date;
