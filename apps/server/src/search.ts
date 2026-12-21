import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Database } from '@taube-bot/platform/db';
import { context, search } from '@taube-bot/search/server-domain';
import * as z from 'zod';

const request = z.strictObject({
  q: z
    .string()
    .max(160)
    .regex(/[\p{L}\p{N}]/u)
    .refine((text) => !text.includes('\0')),
  offset: z.number().int().min(0).max(1_000_000).default(0),
});

/** Query terms stay in the request body and out of access logs and history. */
export function searchRoutes(db: Database, guard: MiddlewareHandler) {
  const routes = new Hono();
  routes.use(guard);
  routes.use(async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });
  routes.post('/', bodyLimit({ maxSize: 2048 }), async (c) => {
    const parsed = request.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.body(null, 400);
    return c.json(search(db, parsed.data.q, parsed.data.offset));
  });
  routes.get('/:id', (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isSafeInteger(id) || !id) return c.body(null, 400);
    const hit = context(db, id);
    return hit ? c.json(hit) : c.body(null, 404);
  });
  return routes;
}
