import type { THEMES } from './device-settings.constants';

export type Theme = (typeof THEMES)[number];

export function isDark(theme: Theme, deviceIsDark: boolean): boolean {
  return theme === 'dark' || (theme === 'system' && deviceIsDark);
}
