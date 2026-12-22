import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { MemoryCommand } from '@taube-bot/chat/contracts';
import type { MemoryStore } from '@taube-bot/chat/server-domain';
import { readBody } from './read-input';
const MAX_BYTES = 16 * 1024;
export function createMemoryRoutes({
  guard,
  store,
}: {
  guard: MiddlewareHandler;
  store: MemoryStore;
}) {
  const routes = new Hono();
  routes.use(guard);
  routes.post('/', bodyLimit({ maxSize: MAX_BYTES }), async (c) => {
    c.header('Cache-Control', 'no-store');
    const result = await readBody(c, MemoryCommand);
    if (!result.ok) return c.json({ items: [], nextOffset: null, error: 'invalid' }, 400);
    return c.json(store.command(result.value));
  });
  return routes;
}
