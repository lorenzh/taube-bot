import { type AuthDomain, type AuthenticatedSession } from '@taube-bot/auth/server-domain';
import { rateLimit, type Clock } from '@taube-bot/platform/server-kit';
import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AuthEnv } from './auth-env';
import { PASSKEY_RATE_LIMIT } from './auth-routes';

const FORBIDDEN = 403;
export function createReauthentication(
  auth: AuthDomain,
  guard: MiddlewareHandler<AuthEnv>,
  clock: Clock,
) {
  const routes = new Hono<AuthEnv>();
  const { verification } = auth;
  routes.use(async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });
  routes.use(guard);
  routes.use(bodyLimit({ maxSize: 65536 }));
  routes.use(
    rateLimit({
      ...PASSKEY_RATE_LIMIT,
      clock,
      key: (c) => (c.get('authSession') as AuthenticatedSession).sessionId,
    }),
  );
  routes.post('/options', async (c) => c.json(await verification.options(c.var.authSession)));
  routes.post('/verify', async (c) => {
    const body = await c.req.json<unknown>().catch(() => null);
    const ok = await verification.verify(c.var.authSession, body);
    return ok ? c.json({ ok }) : c.body(null, FORBIDDEN);
  });
  return {
    routes,
    fresh: verification.fresh,
    async authorized(headers: Headers) {
      const session = await auth.engine.session(headers);
      return session !== null && verification.fresh(session.sessionId);
    },
  };
}
