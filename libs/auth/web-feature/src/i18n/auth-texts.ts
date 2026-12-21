import { provideTranslocoScope } from '@jsverse/transloco';

/**
 * The texts of the auth pages as the Transloco scope `auth` (spec §10.4). Every smart
 * component of this library lists it in its `providers`, so the dumb components below it
 * find their `auth.*` keys too.
 */
export function provideAuthTexts() {
  return provideTranslocoScope({
    scope: 'auth',
    loader: {
      de: () => import('./de').then((texts) => texts.de),
      en: () => import('./en').then((texts) => texts.en),
    },
  });
}
