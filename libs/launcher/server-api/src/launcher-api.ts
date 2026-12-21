import type { Launcher } from '@taube-bot/launcher/server-domain';
import type { Logger } from '@taube-bot/platform/server-kit';
import { Hono } from 'hono';
import { requireSecret } from './http/require-secret';
import { addContainerRoutes } from './routes/container-routes';
import { addExecRoutes } from './routes/exec-routes';

export interface LauncherApiOptions {
  readonly launcher: Launcher;
  /** Content of `launcher.secret`. */
  readonly secret: string;
  readonly logger: Logger;
}

/**
 * The launcher API for the network `control` (spec §8.1). Every request needs the
 * shared secret. Logs method, path and status, never a body.
 */
export function createLauncherApi({ launcher, secret, logger }: LauncherApiOptions): Hono {
  const app = new Hono();
  app.use(async (c, next) => {
    await next();
    logger.info('request', { method: c.req.method, path: c.req.path, status: c.res.status });
  });
  app.use(requireSecret(secret));
  addContainerRoutes(app, launcher);
  addExecRoutes(app, launcher);
  return app;
}
