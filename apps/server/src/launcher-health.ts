import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';

const PERIOD_MS = 30_000;

interface MonitorOptions {
  launcher: Pick<LauncherClient, 'host'>;
  clock: Clock;
  logger: Logger;
  notify: (event: { kind: 'launcherFailed' }) => void;
}

/**
 * Probe the same authenticated endpoint as Docker, independently of browser traffic.
 * The client bounds the probe and returns failures as codes. Wait for it before
 * scheduling the next one so an outage cannot build a queue of pending probes.
 */
export function monitorLauncher({ launcher, clock, logger, notify }: MonitorOptions) {
  let stopped = false;
  let down = false;
  const schedule = () => clock.setTimer(() => void check(), PERIOD_MS);
  async function check() {
    const host = await launcher.host();
    if (stopped) return;
    if (!host.ok && !down) {
      logger.warn('launcher health check failed', { code: host.code });
      notify({ kind: 'launcherFailed' });
    } else if (host.ok && down) {
      logger.info('launcher recovered', {});
    }
    down = !host.ok;
    timer = schedule();
  }
  let timer = schedule();
  return () => {
    stopped = true;
    timer.cancel();
  };
}
