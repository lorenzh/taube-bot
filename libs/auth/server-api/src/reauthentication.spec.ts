import { afterEach, expect, it, setSystemTime } from 'bun:test';
import { createReauthentication } from './reauthentication';
import { requireSession } from './require-session';
import { registerPasskey, signIn } from './testing/auth-harness';
import { freshServer } from './testing/servers';

afterEach(() => setSystemTime());

async function setup() {
  const server = freshServer();
  const { app, auth, clock, setupToken } = server;
  const live = createReauthentication(auth, requireSession(auth.engine), clock);
  app.route('/live', live.routes);
  app.get('/check', async (c) => c.json(await live.authorized(c.req.raw.headers)));
  const owner = server.browser();
  const phone = server.authenticator();
  await registerPasskey(owner, phone, { setupToken, name: 'Phone' });
  async function assertion() {
    const options = await owner.post('/live/options', {});
    expect(options.headers.get('cache-control')).toBe('no-store');
    return phone.authenticate((await options.json()) as { challenge: string });
  }
  return { ...server, owner, phone, assertion };
}

it('requires a separate single-use assertion and expires ten minutes after verification', async () => {
  const { owner, assertion, advance, browser, phone } = await setup();
  const laptop = browser();
  expect((await laptop.post('/live/options', {})).status).toBe(401);
  await signIn(laptop, phone);
  expect(await (await owner.get('/check')).json()).toBe(false);
  const proof = await assertion();
  expect((await laptop.post('/live/verify', proof)).status).toBe(403);
  expect((await owner.post('/live/verify', proof)).status).toBe(200);
  expect((await owner.post('/live/verify', proof)).status).toBe(403);
  expect(await (await laptop.get('/check')).json()).toBe(false);
  advance(599_999);
  expect(await (await owner.get('/check')).json()).toBe(true);
  advance(1);
  expect(await (await owner.get('/check')).json()).toBe(false);
});

it('checks session revocation even during a valid grant', async () => {
  const { owner, assertion, browser, phone } = await setup();
  const laptop = browser();
  await signIn(laptop, phone);
  expect((await owner.post('/live/verify', await assertion())).status).toBe(200);
  expect((await laptop.delete('/api/auth/devices')).status).toBe(204);
  expect(await (await owner.get('/check')).json()).toBe(false);
});

it('rejects expired, malformed and presence-only assertions', async () => {
  const { owner, assertion, advance, phone } = await setup();
  const stale = await assertion();
  advance(300_000);
  expect((await owner.post('/live/verify', stale)).status).toBe(403);
  await assertion();
  expect((await owner.post('/live/verify', {})).status).toBe(403);
  phone.skipVerification();
  expect((await owner.post('/live/verify', await assertion())).status).toBe(403);
  expect(await (await owner.get('/check')).json()).toBe(false);
});

it('rejects oversized assertions before consuming the challenge', async () => {
  const { owner, assertion } = await setup();
  const proof = await assertion();
  expect((await owner.post('/live/verify', { ...proof, padding: 'x'.repeat(65536) })).status).toBe(
    413,
  );
  expect((await owner.post('/live/verify', proof)).status).toBe(200);
});
