import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { Hono } from 'hono';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serveWebApp } from './serve-web-app';

const INDEX = '<!doctype html><title>synthetic app</title>';
let root = '';
let outside = '';

beforeAll(async () => {
  const base = await mkdtemp(join(tmpdir(), 'web-app-'));
  root = join(base, 'web');
  outside = join(base, 'secret.txt');
  await mkdir(join(root, 'media'), { recursive: true });
  await writeFile(join(root, 'index.html'), INDEX);
  await writeFile(join(root, 'main-ABC123.js'), 'console.log(1);');
  await writeFile(outside, 'synthetic secret');
});

afterAll(() => rm(join(root, '..'), { recursive: true, force: true }));

function app() {
  const hono = new Hono();
  hono.get('/api/health', (c) => c.json({ status: 'ok' }));
  hono.use(serveWebApp(root));
  return hono;
}

describe('serveWebApp', () => {
  it('§1: serves a built file of the web app', async () => {
    const response = await app().request('/main-ABC123.js');

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('console.log(1);');
  });

  it('§1: answers an app route such as /agents/:id with index.html', async () => {
    const response = await app().request('/agents/research');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(await response.text()).toBe(INDEX);
  });

  it('§1: answers a folder of the build with index.html', async () => {
    const response = await app().request('/media');

    expect(await response.text()).toBe(INDEX);
  });

  it('leaves /api to the API routes', async () => {
    const health = await app().request('/api/health');
    const unknown = await app().request('/api/unknown');

    expect(await health.json()).toEqual({ status: 'ok' });
    expect(unknown.status).toBe(404);
  });

  it('never serves a file outside the web folder', async () => {
    const response = await app().request('/..%2fsecret.txt');

    expect(await response.text()).toBe(INDEX);
  });

  it('serves nothing for a request that changes state', async () => {
    const response = await app().request('/agents', { method: 'POST' });

    expect(response.status).toBe(404);
  });
});
