/**
 * Failures the app has before any server code exists (no answer, an answer that is no
 * `ServerSettingsView`). Texts: `errors.settings-client.*` in `libs/shared/i18n`.
 */
export const SETTINGS_CLIENT_ERROR = {
  network: 'settings-client.network',
  failed: 'settings-client.failed',
} as const;

export type SettingsClientErrorCode =
  (typeof SETTINGS_CLIENT_ERROR)[keyof typeof SETTINGS_CLIENT_ERROR];
