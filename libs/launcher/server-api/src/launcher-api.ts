import type { Launcher } from '@taube-bot/launcher/server-domain';
import type { Logger } from '@taube-bot/platform/server-kit';
import { LAUNCHER_ERROR, type LauncherErrorBody } from '@taube-bot/platform/launcher-contracts';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { requireSecret } from './http/require-secret';
import { addContainerRoutes } from './routes/container-routes';
import { addExecRoutes } from './routes/exec-routes';

/** No launcher request needs more; exec stdin of a login fits many times over. */
const MAX_BODY_BYTES = 1024 * 1024;

export interface LauncherApiOptions {
  readonly launcher: Launcher;
  /** Content of `launcher.secret`. */
  readonly secret: string;
  readonly logger: Logger;
}

/**
 * The launcher API for the network `control` (spec §8.1). Every request needs the
 * shared secret and a body of at most 1 MiB. Logs method, path and status, never a body.
 */
export function createLauncherApi({ launcher, secret, logger }: LauncherApiOptions): Hono {
  const app = new Hono();
  app.use(async (c, next) => {
    await next();
    logger.info('request', { method: c.req.method, path: c.req.path, status: c.res.status });
  });
  app.use(requireSecret(secret));
  app.use(
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json<LauncherErrorBody>({ code: LAUNCHER_ERROR.invalidRequest }, 413),
    }),
  );
  addContainerRoutes(app, launcher);
  addExecRoutes(app, launcher);
  return app;
}
