import { CLIENT_ADDRESS_HEADER, type AuthDomain } from '@taube-bot/auth/server-domain';
import {
  addressBucket,
  clientAddress,
  rateLimit,
  type Clock,
} from '@taube-bot/platform/server-kit';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import type { AuthEnv } from './auth-env';
import { createOwnRoutes } from './own-routes';

const MS_PER_MINUTE = 60_000;

/** Spec §11.4: passkey ceremonies per client and minute; a login takes two requests. */
export const PASSKEY_RATE_LIMIT = { limit: 20, windowMs: MS_PER_MINUTE } as const;

export interface AuthRoutesOptions {
  readonly auth: AuthDomain;
  readonly clock: Clock;
  /** `EDGE_SUBNET`: only nginx in it may name the client in `X-Forwarded-For` (spec §11.5). */
  readonly edgeSubnet: string | undefined;
}

/**
 * Auth answers carry sessions, passkeys and the security log: no cache may keep them.
 * Better Auth's responses can have immutable headers, so those are copied.
 */
const noStore: MiddlewareHandler<AuthEnv> = async (c, next) => {
  await next();
  try {
    c.res.headers.set('Cache-Control', 'no-store');
  } catch {
    const response = new Response(c.res.body, c.res);
    response.headers.set('Cache-Control', 'no-store');
    c.res = response;
  }
};

/** Hands a request to Better Auth with the client address the server trusts. */
function withClientAddress(request: Request, address: string): Request {
  const headers = new Headers(request.headers);
  headers.set(CLIENT_ADDRESS_HEADER, address);
  return new Request(request, { headers });
}

/**
 * Routes below `/api/auth` (mount with `app.route(AUTH_BASE_PATH, …)`): the own routes,
 * then Better Auth with the passkey plugin for everything else. The origin check of
 * spec §11.5 runs before, for the whole API.
 */
export function createAuthRoutes({ auth, clock, edgeSubnet }: AuthRoutesOptions): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>();
  app.use(noStore);
  // An IPv6 client usually owns a whole /64, so it counts as one client (spec §11.4).
  const key = (c: Context) => addressBucket(clientAddress(c, edgeSubnet));
  app.use('/passkey/*', rateLimit({ ...PASSKEY_RATE_LIMIT, clock, key }));
  app.route('/', createOwnRoutes({ auth, edgeSubnet }));
  app.on(['GET', 'POST'], '/*', (c) =>
    auth.engine.handle(withClientAddress(c.req.raw, clientAddress(c, edgeSubnet))),
  );
  return app;
}
