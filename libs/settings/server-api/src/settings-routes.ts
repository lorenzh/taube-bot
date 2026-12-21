import {
  SERVER_SETTINGS_BODY_LIMIT_BYTES,
  ServerSettingsChange,
  type ServerSettingsView,
} from '@taube-bot/settings/contracts';
import type { ServerSettingsService } from '@taube-bot/settings/server-domain';
import { err, parseInput, SHARED_ERROR, type Result } from '@taube-bot/shared/contracts';
import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { bodyTooLarge, errorResponse } from './error-status';

/** Where the app API mounts the routes: `app.route(SETTINGS_API_PATH, createSettingsRoutes(…))`. */
export const SETTINGS_API_PATH = '/api/settings';

export interface SettingsRoutesOptions {
  readonly settings: Pick<ServerSettingsService, 'view' | 'update'>;
  /** Runs before every route: the session check, since every device of the user may change them. */
  readonly guard: MiddlewareHandler;
}

async function readChange(
  request: Request,
): Promise<Result<ServerSettingsChange, typeof SHARED_ERROR.invalidInput>> {
  try {
    return parseInput(ServerSettingsChange, await request.json());
  } catch {
    return err(SHARED_ERROR.invalidInput);
  }
}

/** `/api/settings/server` (spec §11.3): read the server settings and change them. */
export function createSettingsRoutes({ settings, guard }: SettingsRoutesOptions): Hono {
  const routes = new Hono();
  routes.use(guard);

  routes.get('/server', async (c) => c.json<ServerSettingsView>(await settings.view()));

  routes.patch(
    '/server',
    bodyLimit({ maxSize: SERVER_SETTINGS_BODY_LIMIT_BYTES, onError: bodyTooLarge }),
    async (c) => {
      const change = await readChange(c.req.raw);
      if (!change.ok) return errorResponse(c, change.code);
      const saved = await settings.update(change.value);
      return saved.ok ? c.json<ServerSettingsView>(saved.value) : errorResponse(c, saved.code);
    },
  );

  return routes;
}
