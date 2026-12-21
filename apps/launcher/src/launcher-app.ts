import { createLauncherApi } from '@taube-bot/launcher/server-api';
import { createDockerEngine } from '@taube-bot/launcher/server-data';
import { createLauncher, type LauncherConfig } from '@taube-bot/launcher/server-domain';
import { systemClock, type Logger } from '@taube-bot/platform/server-kit';
import type { Hono } from 'hono';

export interface LauncherAppOptions {
  readonly config: Pick<LauncherConfig, 'dataDir' | 'dockerSocket'>;
  readonly secret: string;
  readonly logger: Logger;
}

/** Wires Docker, the launcher operations and the API (spec §8.1). */
export function createLauncherApp({ config, secret, logger }: LauncherAppOptions): Hono {
  const launcher = createLauncher({
    docker: createDockerEngine({ socketPath: config.dockerSocket, clock: systemClock }),
    dataDir: config.dataDir,
    clock: systemClock,
    logger,
  });
  return createLauncherApi({ launcher, secret, logger });
}
