import { AUTH_ERROR } from '@taube-bot/auth/contracts';
import type { AuthEngine } from '@taube-bot/auth/server-domain';
import type { Context, MiddlewareHandler } from 'hono';
import type { AuthEnv } from './auth-env';

const UNAUTHORIZED = 401;

function appendCookies(c: Context, cookies: readonly string[]): void {
  for (const cookie of cookies) c.res.headers.append('Set-Cookie', cookie);
}

/**
 * Lets a request through only with a valid session cookie and puts the session into
 * `c.var.authSession`; answers 401 `auth.unauthenticated` otherwise. A sliding refresh
 * of the session (spec §11.4) reaches the browser through the response cookies.
 */
export function requireSession(engine: AuthEngine): MiddlewareHandler<AuthEnv> {
  return async (c, next) => {
    const session = await engine.session(c.req.raw.headers);
    if (session === null) return c.json({ code: AUTH_ERROR.unauthenticated }, UNAUTHORIZED);
    c.set('authSession', session);
    return next().then(() => appendCookies(c, session.setCookies));
  };
}
