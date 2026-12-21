import {
  createLauncherClient,
  LAUNCHER_SECRET_FILE,
  loadLauncherSecret,
  type LauncherClient,
} from '@taube-bot/platform/launcher-client';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';

/** The settings page waits this long for the launcher; a slower answer counts as unknown. */
export const HOST_MEMORY_TIMEOUT_MS = 5_000;

export interface HostMemoryOptions {
  readonly launcherUrl: string;
  /** Folder of `launcher.secret` (spec §3.1). */
  readonly secretsDir: string;
  readonly clock: Clock;
  readonly logger: Logger;
}

/**
 * Docker's `MemTotal` in bytes as the launcher reports it (spec §8.4), or `undefined` while
 * the launcher cannot be asked. The secret is read at the first call, not at start, so a
 * server without a launcher (development, E2E) still starts; a missing secret is tried
 * again at the next call. A failure is logged with its code only.
 */
export function createHostMemory(options: HostMemoryOptions): () => Promise<number | undefined> {
  const { launcherUrl, secretsDir, clock, logger } = options;
  let client: LauncherClient | undefined;

  async function launcher(): Promise<LauncherClient | undefined> {
    if (client !== undefined) return client;
    const secret = await loadLauncherSecret(secretsDir);
    if (!secret.ok) {
      logger.warn('host memory unknown: no launcher secret', {
        code: secret.code,
        file: LAUNCHER_SECRET_FILE,
      });
      return undefined;
    }
    client = createLauncherClient({
      baseUrl: launcherUrl,
      secret: secret.value,
      timeoutMs: HOST_MEMORY_TIMEOUT_MS,
      clock,
    });
    return client;
  }

  return async () => {
    const connected = await launcher();
    const host = await connected?.host();
    if (host === undefined) return undefined;
    if (!host.ok) {
      logger.warn('host memory unknown: the launcher did not answer', { code: host.code });
      return undefined;
    }
    return host.value.memTotalBytes;
  };
}
