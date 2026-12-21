import type { ErrorCatalog, ErrorCode } from '@taube-bot/shared/contracts';

export const SETTINGS_ERROR = {
  /**
   * The launcher did not tell the host's memory, so a change of `maxRunning` or of the memory
   * per container cannot be checked against the budget (spec §8.4, E72). Other changes still work.
   */
  hostUnavailable: 'settings.host-unavailable',
  /** The database refused the write; nothing changed. */
  saveFailed: 'settings.save-failed',
} as const satisfies ErrorCatalog<'settings'>;

export type SettingsErrorCode = ErrorCode<typeof SETTINGS_ERROR>;
