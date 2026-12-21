import {
  LAUNCHER_AUTH_HEADER,
  LAUNCHER_AUTH_SCHEME,
  LAUNCHER_ERROR,
} from '@taube-bot/platform/launcher-contracts';
import type { MiddlewareHandler } from 'hono';
import { createHash, timingSafeEqual } from 'node:crypto';

/** Digests have the same length, so the comparison takes the same time for every guess. */
const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

/**
 * Answers 401 to every request without `Authorization: Bearer <launcher.secret>`
 * (spec §8.1). Compares in constant time.
 */
export function requireSecret(secret: string): MiddlewareHandler {
  const expected = digest(`${LAUNCHER_AUTH_SCHEME} ${secret}`);
  return async (c, next) => {
    const given = digest(c.req.header(LAUNCHER_AUTH_HEADER) ?? '');
    if (!timingSafeEqual(given, expected)) {
      return c.json({ code: LAUNCHER_ERROR.unauthorized }, 401);
    }
    await next();
    return undefined;
  };
}
