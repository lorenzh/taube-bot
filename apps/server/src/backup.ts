import { backup, startBackup } from '@taube-bot/backup/server-domain';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import { getSystemTimeZone } from '@taube-bot/shared/util';
import { Hono, type MiddlewareHandler } from 'hono';
interface Options {
  dataDir: string;
  clock: Clock;
  logger: Logger;
  guard: MiddlewareHandler;
  notify: () => void;
}
export function backupRoutes({ dataDir, clock, logger, guard, notify }: Options) {
  const job = startBackup({
    clock,
    zone: getSystemTimeZone(),
    run: () => backup(dataDir, clock.now()),
    failed() {
      logger.error('nightly backup failed', {});
      notify();
    },
  });
  const routes = new Hono();
  routes.use(guard);
  routes.get('/', (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json(job.status());
  });
  return routes;
}
