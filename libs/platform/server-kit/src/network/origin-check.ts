import type { MiddlewareHandler } from 'hono';
import { SERVER_KIT_ERROR } from '../error-codes.constants';

const FORBIDDEN = 403;
/** Methods that change nothing; every other method must come from the own origin. */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Spec §11.5: only the own domain may call the API or open a WebSocket. Browsers send
 * `Origin` on every POST, PUT, PATCH, DELETE and WebSocket upgrade, so a missing header
 * is refused as well. Use this for the upgrade request of `/ws`.
 */
export function hasAllowedOrigin(request: Request, publicOrigin: string): boolean {
  return request.headers.get('origin') === publicOrigin;
}

/** Answers 403 to a state-changing request whose `Origin` is not `publicOrigin`. */
export function checkOrigin(publicOrigin: string): MiddlewareHandler {
  return async (c, next) => {
    if (!SAFE_METHODS.has(c.req.method) && !hasAllowedOrigin(c.req.raw, publicOrigin)) {
      return c.json({ code: SERVER_KIT_ERROR.originForbidden }, FORBIDDEN, {
        'Cache-Control': 'no-store',
      });
    }
    return next();
  };
}
