import { describe, expect, it } from 'bun:test';
import { Hono } from 'hono';
import { checkOrigin, hasAllowedOrigin } from './origin-check';

const PUBLIC_ORIGIN = 'https://bot.example.com';

function app(): Hono {
  const hono = new Hono();
  hono.use(checkOrigin(PUBLIC_ORIGIN));
  hono.get('/api/thing', (c) => c.json({ read: true }));
  hono.post('/api/thing', (c) => c.json({ written: true }));
  return hono;
}

describe('checkOrigin', () => {
  it('§11.5: accepts a state-changing request from the own origin', async () => {
    const response = await app().request('/api/thing', {
      method: 'POST',
      headers: { origin: PUBLIC_ORIGIN },
    });

    expect(response.status).toBe(200);
  });

  it('§11.5: refuses a state-changing request from a foreign origin', async () => {
    const response = await app().request('/api/thing', {
      method: 'POST',
      headers: { origin: 'https://evil.example.net' },
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: 'server-kit.origin-forbidden' });
  });

  it('§11.5: refuses a state-changing request without an Origin header', async () => {
    const response = await app().request('/api/thing', { method: 'POST' });

    expect(response.status).toBe(403);
  });

  it('§11.5: lets reads through without an Origin header', async () => {
    const response = await app().request('/api/thing');

    expect(response.status).toBe(200);
  });
  it('§11.5: the refusal may not be cached', async () => {
    const response = await app().request('/api/thing', {
      method: 'POST',
      headers: { origin: 'https://evil.example.net' },
    });

    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});

describe('hasAllowedOrigin', () => {
  it('§11.5: accepts a WebSocket upgrade only from the own origin', () => {
    const own = new Request('https://bot.example.com/ws', { headers: { origin: PUBLIC_ORIGIN } });
    const foreign = new Request('https://bot.example.com/ws', {
      headers: { origin: 'https://bot.example.com.evil.example.net' },
    });

    expect(hasAllowedOrigin(own, PUBLIC_ORIGIN)).toBe(true);
    expect(hasAllowedOrigin(foreign, PUBLIC_ORIGIN)).toBe(false);
  });
});
