import { provideTranslocoScope } from '@jsverse/transloco';

/**
 * The texts of the settings page as the Transloco scope `settings` (spec §10.4). Every smart
 * component of this library and the page list it in their `providers`, so the dumb components
 * below them find their `settings.*` keys too. Error texts stay in the root translations.
 */
export function provideSettingsTexts() {
  return provideTranslocoScope({
    scope: 'settings',
    loader: {
      de: () => import('./de').then((texts) => texts.de),
      en: () => import('./en').then((texts) => texts.en),
    },
  });
}
