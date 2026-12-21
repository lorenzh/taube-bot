import { DEFAULT_TOPICS, PushTopics } from '@taube-bot/push/contracts';
import { DEFAULT_FORMAT_PREFERENCES, FormatPreferences } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import {
  DEFAULT_ENTER_SENDS,
  DEFAULT_THEME,
  DEFAULT_TOOL_CALLS_COLLAPSED,
  THEMES,
} from './device-settings.constants';

const { language, displayTimeZone, dateFormat, timeFormat, numberFormat } = FormatPreferences.shape;
const FORMAT_DEFAULTS = DEFAULT_FORMAT_PREFERENCES;

/**
 * Settings of this device (§11.3). The language and the formats are `FormatPreferences`, which
 * the device later sends with its push subscription. Each field falls back to its default on
 * its own, so an invalid design does not reset the language. The shape is flat on purpose: the
 * script `theme-init.js` of the app reads `theme` and `language` before Angular starts. A change that
 * breaks old values moves `DEVICE_SETTINGS_KEY` to the next version; the device then starts from
 * the defaults, old values are not migrated.
 */
const DeviceSettingsSchema = z.object({
  pushTopics: PushTopics.catch(DEFAULT_TOPICS),
  theme: z.enum(THEMES).catch(DEFAULT_THEME),
  language: language.catch(FORMAT_DEFAULTS.language),
  displayTimeZone: displayTimeZone.catch(FORMAT_DEFAULTS.displayTimeZone),
  dateFormat: dateFormat.catch(FORMAT_DEFAULTS.dateFormat),
  timeFormat: timeFormat.catch(FORMAT_DEFAULTS.timeFormat),
  numberFormat: numberFormat.catch(FORMAT_DEFAULTS.numberFormat),
  /** Chat: tool calls are folded away unless the user opens them. */
  toolCallsCollapsed: z.boolean().catch(DEFAULT_TOOL_CALLS_COLLAPSED),
  /** Chat: Enter sends the message; otherwise it starts a new line. */
  enterSends: z.boolean().catch(DEFAULT_ENTER_SENDS),
});

export type DeviceSettings = z.infer<typeof DeviceSettingsSchema>;

export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = {
  pushTopics: DEFAULT_TOPICS,
  theme: DEFAULT_THEME,
  ...FORMAT_DEFAULTS,
  toolCallsCollapsed: DEFAULT_TOOL_CALLS_COLLAPSED,
  enterSends: DEFAULT_ENTER_SENDS,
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
