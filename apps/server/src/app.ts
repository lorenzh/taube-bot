import type { MigrationFailure, MigrationOutcome } from '@taube-bot/platform/db';
import { serveWebApp } from '@taube-bot/platform/server-kit';
import { Hono } from 'hono';

export const HEALTH_PATH = '/api/health';

const SERVICE_UNAVAILABLE = 503;

export type HealthResponse =
  { status: 'ok' } | { status: 'error'; code: string; migration: string; cause: string };

export interface AppOptions {
  /** Result of the migrations at start; the app serves normal routes only after a success. */
  readonly migration: MigrationOutcome;
  /** Domain routes by mount path, e.g. `/api/agents`; served only after a successful migration. */
  readonly routes?: Readonly<Record<string, Hono>>;
  /** Built web app; when set, the app port serves it besides `/api`. */
  readonly webDir?: string;
}

/** While the database could not be migrated, only the health check answers (spec §10.4). */
function createFailedApp({ code, migration, cause }: MigrationFailure): Hono {
  const app = new Hono();
  app.get(HEALTH_PATH, (c) =>
    c.json<HealthResponse>({ status: 'error', code, migration, cause }, SERVICE_UNAVAILABLE),
  );
  return app;
}

export function createApp({ migration, routes = {}, webDir }: AppOptions): Hono {
  if (!migration.ok) return createFailedApp(migration);
  const app = new Hono();
  app.get(HEALTH_PATH, (c) => c.json<HealthResponse>({ status: 'ok' }));
  for (const [path, domainRoutes] of Object.entries(routes)) {
    app.route(path, domainRoutes);
  }
  if (webDir !== undefined) app.use(serveWebApp(webDir));
  return app;
}
