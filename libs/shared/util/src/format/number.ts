import type { FormatSettings, NumberFormat } from '@taube-bot/shared/contracts';
import { cachedFormatter } from './formatter-cache';

/** Digit options that callers may pass on; style and locale stay with the settings. */
export type NumberOptions = Pick<
  Intl.NumberFormatOptions,
  'minimumFractionDigits' | 'maximumFractionDigits'
>;

interface Separators {
  readonly group: string;
  readonly decimal: string;
}

// The space format uses a no-break space so a number never wraps across lines.
const SEPARATORS: Record<Exclude<NumberFormat, 'locale'>, Separators> = {
  '1.234,5': { group: '.', decimal: ',' },
  '1,234.5': { group: ',', decimal: '.' },
  '1 234,5': { group: '\u00a0', decimal: ',' },
};

// A fixed format replaces the separators of a neutral locale part by part.
const NEUTRAL_LOCALE = 'en-US';

function numberFormatter(locale: string, options: NumberOptions): Intl.NumberFormat {
  const key = `number|${locale}|${options.minimumFractionDigits}|${options.maximumFractionDigits}`;
  return cachedFormatter(key, () => new Intl.NumberFormat(locale, options));
}

/** Number in the chosen number format (spec §11.3, E74). */
export function formatNumber(
  value: number,
  settings: FormatSettings,
  options: NumberOptions = {},
): string {
  if (settings.numberFormat === 'locale') {
    return numberFormatter(settings.language, options).format(value);
  }
  const separators = SEPARATORS[settings.numberFormat];
  return numberFormatter(NEUTRAL_LOCALE, options)
    .formatToParts(value)
    .map((part) =>
      part.type === 'group' || part.type === 'decimal' ? separators[part.type] : part.value,
    )
    .join('');
}
