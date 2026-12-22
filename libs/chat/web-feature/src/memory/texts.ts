import { provideTranslocoScope } from '@jsverse/transloco';

export function provideMemoryTexts() {
  return provideTranslocoScope({
    scope: 'memory',
    loader: {
      de: () => import('./de').then((texts) => texts.de),
      en: () => import('./en').then((texts) => texts.en),
    },
  });
}
