import { PushSubscription, RemoveSubscription } from '@taube-bot/push/contracts';
import type { PushService } from '@taube-bot/push/server-domain';
import { SHARED_ERROR } from '@taube-bot/shared/contracts';
import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';

const MAX_BYTES = 8192;
const invalid = { code: SHARED_ERROR.invalidInput };
export function createPushRoutes(
  service: Pick<PushService, 'status' | 'save' | 'remove'>,
  guard: MiddlewareHandler,
) {
  const routes = new Hono();
  routes.use(guard);
  routes.use(bodyLimit({ maxSize: MAX_BYTES, onError: (c) => c.json(invalid, 413) }));
  routes.get('/', (c) => c.json(service.status()));
  routes.put('/', async (c) => {
    const parsed = PushSubscription.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    if (!service.save(parsed.data)) return c.json(invalid, 409);
    return c.json(service.status());
  });
  routes.delete('/', async (c) => {
    const parsed = RemoveSubscription.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json(invalid, 400);
    service.remove(parsed.data.endpoint);
    return c.json(service.status());
  });
  return routes;
}
