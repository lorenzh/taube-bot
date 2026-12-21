import type { Database } from '@taube-bot/platform/db';
import type { RealtimeHub } from '@taube-bot/platform/realtime/server';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import { SETTINGS_CHANGED } from '@taube-bot/settings/contracts';
import { createSettingsRoutes } from '@taube-bot/settings/server-api';
import { openServerSettings, type ServerSettingsService } from '@taube-bot/settings/server-domain';
import type { Hono, MiddlewareHandler } from 'hono';
import type { APP_EVENTS } from './realtime';

export { SETTINGS_API_PATH } from '@taube-bot/settings/server-api';

export interface SettingsStart {
  readonly db: Database;
  readonly clock: Clock;
  readonly logger: Logger;
  /** Session check in front of the routes. */
  readonly guard: MiddlewareHandler;
  readonly hub: Pick<RealtimeHub<typeof APP_EVENTS>, 'publish'>;
  /** Docker's `MemTotal` from the launcher; `undefined` while it is unknown (spec §8.4). */
  readonly hostMemoryBytes: () => Promise<number | undefined>;
}

/**
 * Wires the server settings: every saved change goes to all open devices as `settings.changed`.
 * `service` is what the container control and the chat read (`current()`, `onChange()`).
 */
export function startSettings({ db, clock, logger, guard, hub, hostMemoryBytes }: SettingsStart): {
  readonly service: ServerSettingsService;
  readonly routes: Hono;
} {
  const service = openServerSettings({
    db,
    clock,
    logger,
    hostMemoryBytes,
    publish(settings) {
      const published = hub.publish(SETTINGS_CHANGED, settings);
      if (!published.ok) logger.error('settings.changed was not sent', { code: published.code });
    },
  });
  return { service, routes: createSettingsRoutes({ settings: service, guard }) };
}
