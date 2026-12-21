import {
  EnsureRequest,
  LAUNCHER_ROUTES,
  type ContainerName,
} from '@taube-bot/platform/launcher-contracts';
import type { Launcher, LauncherResult } from '@taube-bot/launcher/server-domain';
import type { Context, Hono } from 'hono';
import { body, containerParam } from '../http/parse';
import { errorResponse } from '../http/responses';

const noContent = (c: Context): Response => c.body(null, 204);
const asJson = (c: Context, value: object): Response => c.json(value);

/** Checks the container name, runs the operation and answers with the result. */
function onContainer<Value>(
  operation: (c: Context, name: ContainerName) => Promise<LauncherResult<Value>>,
  answer: (c: Context, value: Value) => Response,
) {
  return async (c: Context): Promise<Response> => {
    const name = containerParam(c);
    if (!name.ok) return errorResponse(c, name.code);
    const result = await operation(c, name.value);
    return result.ok ? answer(c, result.value) : errorResponse(c, result.code);
  };
}

/** `ensure` and `recreate` take the same body. */
function withSettings(run: Launcher['ensure']) {
  return async (c: Context, name: ContainerName) => {
    const request = await body(c, EnsureRequest);
    return request.ok ? run(name, request.value) : request;
  };
}

/** Routes of the container lifecycle (spec §8.1). */
export function addContainerRoutes(app: Hono, launcher: Launcher): void {
  app.get(LAUNCHER_ROUTES.host, async (c) => {
    const host = await launcher.host();
    return host.ok ? c.json(host.value) : errorResponse(c, host.code);
  });
  app.get(LAUNCHER_ROUTES.status, async (c) => {
    const status = await launcher.status();
    return status.ok ? c.json({ containers: status.value }) : errorResponse(c, status.code);
  });
  app.post(LAUNCHER_ROUTES.ensure, onContainer(withSettings(launcher.ensure), asJson));
  app.post(LAUNCHER_ROUTES.recreate, onContainer(withSettings(launcher.recreate), asJson));
  app.post(
    LAUNCHER_ROUTES.start,
    onContainer((_c, name) => launcher.start(name), noContent),
  );
  app.post(
    LAUNCHER_ROUTES.stop,
    onContainer((_c, name) => launcher.stop(name), noContent),
  );
  app.delete(
    LAUNCHER_ROUTES.remove,
    onContainer((_c, name) => launcher.remove(name), noContent),
  );
}
