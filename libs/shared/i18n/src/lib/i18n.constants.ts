import { DEFAULT_FORMAT_PREFERENCES } from '@taube-bot/shared/contracts';

/** Start and fallback language of the interface (spec §10.4). */
export const DEFAULT_LANGUAGE = DEFAULT_FORMAT_PREFERENCES.language;

/** Translations of server error codes live under `errors.<code>`. */
export const ERRORS_KEY = 'errors';

/** Text for an error code without a translation; it shows the raw code as `{{code}}`. */
export const UNKNOWN_ERROR_KEY = `${ERRORS_KEY}.unknown`;
