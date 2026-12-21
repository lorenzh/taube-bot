import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import type { Logger } from '@taube-bot/platform/server-kit';

/**
 * Docker's `MemTotal` in bytes as the launcher reports it (spec §8.4), or `undefined` while it
 * cannot be told: no launcher (development, E2E) or a launcher that fails. The launcher client
 * bounds each call with its own timeout. A failure is logged with its code only.
 */
export function createHostMemory(
  launcher: LauncherClient | undefined,
  logger: Logger,
): () => Promise<number | undefined> {
  return async () => {
    if (launcher === undefined) return undefined;
    const host = await launcher.host();
    if (!host.ok) {
      logger.warn('host memory unknown: the launcher did not answer', { code: host.code });
      return undefined;
    }
    return host.value.memTotalBytes;
  };
}
