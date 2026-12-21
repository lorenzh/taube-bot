import { provideTranslocoScope } from '@jsverse/transloco';

/**
 * The texts of the vault and audit as the Transloco scope `vault` (spec §10.4). Every
 * page of this library lists it in its `providers`, so the dumb components below it find
 * their `vault.*` keys too.
 */
export function provideVaultTexts() {
  return provideTranslocoScope({
    scope: 'vault',
    loader: {
      de: () => import('./de').then((texts) => texts.de),
      en: () => import('./en').then((texts) => texts.en),
    },
  });
}
