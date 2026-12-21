import type { Context, MiddlewareHandler } from 'hono';
import type { Clock } from '../clock/clock';
import { SERVER_KIT_ERROR } from '../error-codes.constants';

const TOO_MANY_REQUESTS = 429;
const MS_PER_SECOND = 1000;
/** Above this many clients, windows that have ended are dropped so memory stays bounded. */
const PRUNE_ABOVE = 10_000;

export interface RateLimitOptions {
  /** Requests a client may make per window. */
  readonly limit: number;
  readonly windowMs: number;
  readonly clock: Clock;
  /** Identifies the client, usually its address (`clientAddress`). */
  readonly key: (c: Context) => string;
}

interface Window {
  readonly startedAt: number;
  count: number;
}

function pruneEnded(windows: Map<string, Window>, now: number, windowMs: number): void {
  for (const [key, window] of windows) {
    if (now - window.startedAt >= windowMs) windows.delete(key);
  }
}

/** Fixed window per client, kept in memory: a restart resets the counts. */
export function rateLimit({ limit, windowMs, clock, key }: RateLimitOptions): MiddlewareHandler {
  const windows = new Map<string, Window>();
  return async (c, next) => {
    const now = clock.now().getTime();
    if (windows.size > PRUNE_ABOVE) pruneEnded(windows, now, windowMs);
    const client = key(c);
    const current = windows.get(client);
    const window =
      current === undefined || now - current.startedAt >= windowMs
        ? { startedAt: now, count: 0 }
        : current;
    window.count += 1;
    windows.set(client, window);
    if (window.count > limit) {
      const retryAfterMs = window.startedAt + windowMs - now;
      c.header('Retry-After', String(Math.ceil(retryAfterMs / MS_PER_SECOND)));
      return c.json({ code: SERVER_KIT_ERROR.rateLimited }, TOO_MANY_REQUESTS);
    }
    return next();
  };
}
