import { createAuthRoutes } from '@taube-bot/auth/server-api';
import { AUTH_BASE_PATH, type AuthDomain } from '@taube-bot/auth/server-domain';
import type { MigrationFailure } from '@taube-bot/platform/db';
import {
  checkOrigin,
  serveWebApp,
  type Clock,
  type RequestIpSource,
} from '@taube-bot/platform/server-kit';
import { Hono } from 'hono';

export const HEALTH_PATH = '/api/health';

const SERVICE_UNAVAILABLE = 503;

export type HealthResponse =
  { status: 'ok' } | { status: 'error'; code: string; migration: string; cause: string };

export interface AppOptions {
  readonly auth: AuthDomain;
  readonly clock: Clock;
  /** `PUBLIC_ORIGIN`: the only origin that may change state (spec §11.5). */
  readonly publicOrigin: string;
  /** `EDGE_SUBNET`: the network of nginx (spec §11.5). */
  readonly edgeSubnet: string | undefined;
  /** Domain routes by mount path, e.g. `/api/agents`; each guards itself with `requireSession`. */
  readonly routes?: Readonly<Record<string, Hono>>;
  /** Built web app (`TAUBE_BOT_WEB`); served last, after every API route. */
  readonly webDir?: string;
}

/** While the database could not be migrated, only the health check answers (spec §10.4). */
export function createUnavailableApp({ code, migration, cause }: MigrationFailure): Hono {
  const app = new Hono();
  app.get(HEALTH_PATH, (c) =>
    c.json<HealthResponse>({ status: 'error', code, migration, cause }, SERVICE_UNAVAILABLE),
  );
  return app;
}

/** The app API behind nginx. Routes of other domains use `requireSession` of the auth API. */
export function createApp(options: AppOptions) {
  const { auth, clock, publicOrigin, edgeSubnet, routes = {}, webDir } = options;
  const app = new Hono<{ Bindings: RequestIpSource }>();
  app.use('/api/*', checkOrigin(publicOrigin));
  app.get(HEALTH_PATH, (c) => c.json<HealthResponse>({ status: 'ok' }));
  app.route(AUTH_BASE_PATH, createAuthRoutes({ auth, clock, edgeSubnet }));
  for (const [path, domainRoutes] of Object.entries(routes)) {
    app.route(path, domainRoutes);
  }
  if (webDir !== undefined) app.use(serveWebApp(webDir));
  return app;
}
