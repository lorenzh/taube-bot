/**
 * `localStorage` key of the settings of this device (§11.3). The value is JSON of the shape
 * `{ "theme": "system" | "light" | "dark", "language": "de" | "en" }`; the inline script in
 * apps/web/src/index.html reads the same key before Angular starts. Change both together, and
 * bump the version on a breaking change.
 */
export const DEVICE_SETTINGS_KEY = 'taube-bot.device.v1';

/** Designs of this device: follow the device, always light, always dark. */
export const THEMES = ['system', 'light', 'dark'] as const;

export const DEFAULT_THEME = 'system';

/** Class on `<html>` that switches the Spartan theme to dark. */
export const DARK_CLASS = 'dark';

export const DARK_SCHEME_QUERY = '(prefers-color-scheme: dark)';
