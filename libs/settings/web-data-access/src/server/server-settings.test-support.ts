import type { ServerSettingsView } from '@taube-bot/settings/contracts';

// Synthetic values for the specs of this folder.

export const GIB = 1024 ** 3;

/** An 8 GB host: Docker reports a little less than the installed RAM (spec §8.4). */
export const HOST_BYTES = Math.floor(7.6 * GIB);

export function view(
  settings: Partial<ServerSettingsView['settings']> = {},
  host: ServerSettingsView['host'] = { memTotalBytes: HOST_BYTES },
): ServerSettingsView {
  return {
    settings: {
      idleMinutes: 20,
      maxRunning: 2,
      memoryPerContainerMib: 3072,
      revision: 0,
      updatedAt: null,
      ...settings,
    },
    host,
  };
}
