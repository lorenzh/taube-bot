import { DEFAULT_FORMAT_PREFERENCES, FormatPreferences } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { DEFAULT_THEME, THEMES } from './device-settings.constants';

/**
 * Settings of this device (§11.3). The language is the one of `FormatPreferences`, which the
 * device later sends with its push subscription. Each field falls back to its default on its
 * own, so an invalid design does not reset the language.
 */
const DeviceSettingsSchema = z.object({
  theme: z.enum(THEMES).catch(DEFAULT_THEME),
  language: FormatPreferences.shape.language.catch(DEFAULT_FORMAT_PREFERENCES.language),
});

export type DeviceSettings = z.infer<typeof DeviceSettingsSchema>;

export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = {
  theme: DEFAULT_THEME,
  language: DEFAULT_FORMAT_PREFERENCES.language,
};

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** The settings stored on this device; an invalid or foreign value falls back to the defaults. */
export function parseDeviceSettings(raw: string | null): DeviceSettings {
  if (raw === null) return DEFAULT_DEVICE_SETTINGS;
  const parsed = DeviceSettingsSchema.safeParse(parseJson(raw));
  return parsed.success ? parsed.data : DEFAULT_DEVICE_SETTINGS;
}

export function serializeDeviceSettings(settings: DeviceSettings): string {
  return JSON.stringify(settings);
}
