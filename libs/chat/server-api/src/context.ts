import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { ContextCommand } from '@taube-bot/chat/contracts';
import type { ContextService } from '@taube-bot/chat/server-domain';
import { readBody } from './read-input';
const MAX_BYTES = 16 * 1024;
export function createContextRoutes({
  guard,
  store,
}: {
  guard: MiddlewareHandler;
  store: ContextService;
}) {
  const routes = new Hono();
  routes.use(guard);
  routes.post('/', bodyLimit({ maxSize: MAX_BYTES }), async (c) => {
    c.header('Cache-Control', 'no-store');
    const result = await readBody(c, ContextCommand);
    if (!result.ok) return c.json({ error: 'invalid' }, 400);
    try {
      return c.json(await store.command(result.value));
    } catch {
      return c.json({ error: 'unavailable' }, 400);
    }
  });
  return routes;
}
