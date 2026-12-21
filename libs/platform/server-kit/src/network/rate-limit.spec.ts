import { describe, expect, it } from 'bun:test';
import { Hono } from 'hono';
import { createManualClock } from '../clock/manual-clock';
import { rateLimit } from './rate-limit';

const WINDOW_MS = 60_000;

function appWith(clock = createManualClock(new Date('2026-03-01T10:00:00.000Z'))) {
  const app = new Hono();
  app.use(
    rateLimit({
      limit: 2,
      windowMs: WINDOW_MS,
      clock,
      key: (c) => c.req.header('x-test-client') ?? '',
    }),
  );
  app.post('/api/auth/passkey/verify-authentication', (c) => c.json({ ok: true }));
  const send = (client: string) =>
    app.request('/api/auth/passkey/verify-authentication', {
      method: 'POST',
      headers: { 'x-test-client': client },
    });
  return { clock, send };
}

describe('rateLimit', () => {
  it('§11.4: refuses requests over the limit with 429 and Retry-After', async () => {
    const { send } = appWith();
    await send('203.0.113.7');
    await send('203.0.113.7');

    const response = await send('203.0.113.7');

    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('60');
    expect(await response.json()).toEqual({ code: 'server-kit.rate-limited' });
  });

  it('§11.4: counts each client on its own', async () => {
    const { send } = appWith();
    await send('203.0.113.7');
    await send('203.0.113.7');

    const response = await send('198.51.100.4');

    expect(response.status).toBe(200);
  });

  it('§11.4: accepts requests again once the window has passed', async () => {
    const { clock, send } = appWith();
    await send('203.0.113.7');
    await send('203.0.113.7');
    clock.advance(WINDOW_MS);

    const response = await send('203.0.113.7');

    expect(response.status).toBe(200);
  });
});
