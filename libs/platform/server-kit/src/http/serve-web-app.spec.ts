import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { CONTENT_SECURITY_POLICY_HEADER } from '@taube-bot/shared/contracts';
import { Hono } from 'hono';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serveWebApp } from './serve-web-app';

const INDEX = '<!doctype html><title>synthetic app</title>';
const NO_CACHE = 'no-cache';
const IMMUTABLE = 'public, max-age=31536000, immutable';
let base = '';
let root = '';

beforeAll(async () => {
  base = await mkdtemp(join(tmpdir(), 'web-app-'));
  root = join(base, 'web');
  await mkdir(join(root, 'media'), { recursive: true });
  await writeFile(join(root, 'index.html'), INDEX);
  await writeFile(join(root, 'main-ABC12345.js'), 'console.log(1);');
  await writeFile(join(root, 'chunk-1ffOxfuZ.js'), 'export {};');
  await writeFile(join(root, 'ngsw.json'), '{}');
  await writeFile(join(root, 'ngsw-worker.js'), '// worker');
  await writeFile(join(root, 'favicon.ico'), 'icon');
  await writeFile(join(root, 'manifest.webmanifest'), '{}');
  await writeFile(join(root, '.env'), 'SYNTHETIC=1');
  await writeFile(join(base, 'secret.txt'), 'synthetic secret');
  await symlink(join(base, 'secret.txt'), join(root, 'linked.txt'));
});

afterAll(() => rm(base, { recursive: true, force: true }));

function app() {
  const hono = new Hono();
  hono.get('/api/health', (c) => c.json({ status: 'ok' }));
  hono.use(serveWebApp(root));
  return hono;
}

describe('serveWebApp', () => {
  it('§1: serves a hashed file of the build as immutable', async () => {
    const response = await app().request('/main-ABC12345.js');

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('console.log(1);');
    expect(response.headers.get('cache-control')).toBe(IMMUTABLE);
  });

  it('§1: serves a chunk with a mixed-case hash as immutable', async () => {
    const response = await app().request('/chunk-1ffOxfuZ.js');

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe(IMMUTABLE);
  });

  it('serves the install manifest with its web app MIME type', async () => {
    const response = await app().request('/manifest.webmanifest');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/manifest+json');
  });

  it('§1: serves a file without a hash without a cache header', async () => {
    const response = await app().request('/favicon.ico');

    expect(await response.text()).toBe('icon');
    expect(response.headers.get('cache-control')).toBeNull();
  });

  it('§1: answers an app route such as /agents/:id with index.html, never cached', async () => {
    const response = await app().request('/agents/research');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(response.headers.get('cache-control')).toBe(NO_CACHE);
    expect(await response.text()).toBe(INDEX);
  });

  it.each(['/', '/index.html', '/ngsw.json', '/ngsw-worker.js'])(
    '§11.5: never caches %s, so a new build reaches the PWA',
    async (path) => {
      const response = await app().request(path);

      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe(NO_CACHE);
    },
  );

  it('§1: answers a folder of the build with index.html', async () => {
    const response = await app().request('/media');

    expect(await response.text()).toBe(INDEX);
  });

  it('answers a missing file with an extension with 404, not index.html', async () => {
    const response = await app().request('/main-OLD99999.js');

    expect(response.status).toBe(404);
  });

  it('leaves /api to the API routes', async () => {
    const health = await app().request('/api/health');
    const unknown = await app().request('/api/unknown');

    expect(await health.json()).toEqual({ status: 'ok' });
    expect(unknown.status).toBe(404);
  });

  it.each([
    ['a path that leaves the folder', '/..%2fsecret.txt'],
    ['a NUL byte', '/%00'],
    ['a dot file', '/.env'],
    ['a symlink out of the folder', '/linked.txt'],
  ])('answers %s with 404', async (_case, path) => {
    const response = await app().request(path);

    expect(response.status).toBe(404);
  });

  it('serves nothing for a request that changes state', async () => {
    const response = await app().request('/agents', { method: 'POST' });

    expect(response.status).toBe(404);
  });

  it.each(['/', '/agents/research', '/main-ABC12345.js', '/favicon.ico'])(
    '§10.4: sends the Content Security Policy and the security headers with %s',
    async (path) => {
      const response = await app().request(path);

      expect(response.headers.get('content-security-policy')).toBe(CONTENT_SECURITY_POLICY_HEADER);
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    },
  );

  it('§10.4: sends no web app headers with an API answer', async () => {
    const response = await app().request('/api/health');

    expect(response.headers.get('content-security-policy')).toBeNull();
  });
});
