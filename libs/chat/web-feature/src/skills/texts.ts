import { provideTranslocoScope } from '@jsverse/transloco';

export function provideSkillTexts() {
  return provideTranslocoScope({
    scope: 'skills',
    loader: {
      de: () => import('./de').then((texts) => texts.de),
      en: () => import('./en').then((texts) => texts.en),
    },
  });
}
