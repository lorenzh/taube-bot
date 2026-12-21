/**
 * `localStorage` key of the settings of this device (§11.3). The version is part of the key: a
 * change that old values cannot satisfy moves it to `v2`, the old key stays unread and the
 * device starts from the defaults instead of misreading it. The value is JSON of the shape
 * `DeviceSettings`; the inline script in apps/web/src/index.html reads `theme` and `language`
 * from the same key before Angular starts. Change both together.
 */
export const DEVICE_SETTINGS_KEY = 'taube-bot.device.v1';

export const DEFAULT_TOOL_CALLS_COLLAPSED = true;

export const DEFAULT_ENTER_SENDS = true;

/** Designs of this device: follow the device, always light, always dark. */
export const THEMES = ['system', 'light', 'dark'] as const;

export const DEFAULT_THEME = 'system';

/** Class on `<html>` that switches the Spartan theme to dark. */
export const DARK_CLASS = 'dark';

export const DARK_SCHEME_QUERY = '(prefers-color-scheme: dark)';
