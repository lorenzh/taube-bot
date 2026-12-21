import * as z from 'zod';
import { DEFAULT_THEME, THEMES } from './device-settings.constants';

export type Theme = (typeof THEMES)[number];

const deviceSettingsSchema = z.object({ theme: z.enum(THEMES) });

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** The design stored on this device; an invalid or foreign value falls back to the default (§11.3). */
export function parseTheme(raw: string | null): Theme {
  if (raw === null) return DEFAULT_THEME;
  const parsed = deviceSettingsSchema.safeParse(parseJson(raw));
  return parsed.success ? parsed.data.theme : DEFAULT_THEME;
}

export function serializeTheme(theme: Theme): string {
  return JSON.stringify({ theme } satisfies z.infer<typeof deviceSettingsSchema>);
}

export function isDark(theme: Theme, deviceIsDark: boolean): boolean {
  return theme === 'dark' || (theme === 'system' && deviceIsDark);
}
