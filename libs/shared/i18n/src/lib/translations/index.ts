import type { Language } from '@taube-bot/shared/contracts';
import { de } from './de';
import { en } from './en';
import type { Messages } from './messages';

/** Root translations of every language. Bundled with the app, so the first render has its texts. */
export const TRANSLATIONS: Record<Language, Messages<typeof de>> = { de, en };
