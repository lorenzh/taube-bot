import { provideTranslocoScope } from '@jsverse/transloco';

/**
 * The texts of the agent list and the chat as the Transloco scope `chat` (spec §10.4). Every
 * page of this library lists it in its `providers`, so the dumb components below it find
 * their `chat.*` keys too.
 */
export function provideChatTexts() {
  return provideTranslocoScope({
    scope: 'chat',
    loader: {
      de: () => import('./de').then((texts) => texts.de),
      en: () => import('./en').then((texts) => texts.en),
    },
  });
}
