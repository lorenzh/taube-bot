import { type EnvironmentProviders, isDevMode, type Provider } from '@angular/core';
import { provideTransloco } from '@jsverse/transloco';
import { LANGUAGES } from '@taube-bot/shared/contracts';
import { BundledLoader } from './bundled-loader';
import { DEFAULT_LANGUAGE } from './i18n.constants';

/**
 * Transloco for the app (spec §10.4): one build, the language switches at runtime, German is
 * the start and fallback language. The stored language of this device is applied by
 * `LanguageStore` of `@taube-bot/settings/web-data-access`.
 */
export function provideI18n(): (Provider | EnvironmentProviders)[] {
  return provideTransloco({
    config: {
      availableLangs: [...LANGUAGES],
      defaultLang: DEFAULT_LANGUAGE,
      fallbackLang: DEFAULT_LANGUAGE,
      reRenderOnLangChange: true,
      prodMode: !isDevMode(),
      missingHandler: { useFallbackTranslation: true },
    },
    loader: BundledLoader,
  });
}
