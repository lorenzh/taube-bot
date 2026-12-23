import {
  createBrowser,
  createSoftAuthenticator,
  registerPasskey,
} from '@taube-bot/auth/server-api/testing';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startDatabase } from '../database';
import { startServerApp } from '../server-app';
import { liveWire } from './wire';
import { test, expect } from 'bun:test';
import { AgentId, ok } from '@taube-bot/shared/contracts';
import { ExecId } from '@taube-bot/platform/launcher-contracts';
import type { ExecClientFrame } from '@taube-bot/platform/launcher-client';
import { upgradeWebSocket } from '@hono/bun';
import { Hono } from 'hono';
import { realtimeWebSocketHandler } from '@taube-bot/platform/realtime/server';
import { liveSockets } from './sockets';
import type { Connection } from './bridge';

function fixture() {
  const entered: string[] = [];
  const opened: string[] = [];
  const killed = Promise.withResolvers<string>();
  const start = Promise.withResolvers<void>();
  async function* frames(): AsyncGenerator<ExecClientFrame> {
    await start.promise;
    yield { type: 'output', stream: 'stdout', data: 'READY\nSGVsbG8=\n' };
    await killed.promise;
  }
  const options: Connection = {
    agent: AgentId.parse('first'),
    session: 'session-one',
    tab: 1,
    mode: 'terminal',
    fresh: () => true,
    authorized: async () => true,
    touch: () => undefined,
    settings: {
      desktop: true,
      terminal: true,
      browser: true,
      computer: false,
      takeover: true,
      resolution: '1280x800',
      idleMinutes: 10,
    },
    launcher: {
      exec: async (name, body, request) => {
        opened.push(name);
        expect(body.cwd).toBe('/');
        return ok({
          execId: ExecId.parse(name + '.' + crypto.randomUUID()),
          frames: frames(),
          input: async (line) => {
            if (request?.signal?.aborted) throw Error('Already detached');
            entered.push(line);
            return ok(undefined);
          },
          kill: async (signal) => {
            killed.resolve(signal ?? 'TERM');
            return ok(undefined);
          },
        });
      },
    },
  };
  return { options, entered, opened, killed, start };
}
function listen(options: Connection) {
  const live = liveSockets();
  const app = new Hono();
  app.get('/', (c) => upgradeWebSocket(c, live.events(options)));
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: app.fetch,
    websocket: realtimeWebSocketHandler,
  });
  function connect() {
    const ws = new WebSocket('ws://127.0.0.1:' + server.port);
    const message = Promise.withResolvers<unknown>();
    ws.onmessage = (e) => message.resolve(e.data);
    const opened = new Promise<void>((resolve) => {
      ws.onopen = () => resolve();
    });
    const closed = new Promise<void>((resolve) => {
      ws.onclose = () => resolve();
    });
    return { ws, opened, closed, message: message.promise };
  }
  return { live, connect, stop: () => server.stop(true) };
}
test('input waits for READY, reconnect keeps the process and close is session scoped', async () => {
  const { options, entered, opened, killed, start } = fixture();
  const { live, connect, stop } = listen(options);
  try {
    const first = connect();
    await first.opened;
    first.ws.send('echo test\r');
    await Bun.sleep(20);
    expect(entered).toEqual([]);
    start.resolve();
    expect(await first.message).toBe('Hello');
    expect(entered).toEqual([Buffer.from('echo test\r').toString('base64') + '\n']);
    first.ws.close();
    await first.closed;
    const second = connect();
    await second.opened;
    second.ws.send(new Uint8Array([0, 80, 0, 24]));
    await Bun.sleep(25);
    expect(entered.at(-1)).toBe('resize 80 24\n');
    expect(opened).toEqual(['agent-first']);
    live.close(options.agent, 'other', 1);
    expect(second.ws.readyState).toBe(WebSocket.OPEN);
    live.close(options.agent, options.session, 1);
    expect(await killed.promise).toBe('TERM');
    await second.closed;
  } finally {
    live.close(options.agent);
    stop();
  }
});
test('a controller disconnect terminates the bridge without waiting for the reconnect window', async () => {
  const f = fixture();
  const { live, connect, stop } = listen({ ...f.options, mode: 'control' });
  try {
    const client = connect();
    await client.opened;
    client.ws.close();
    expect(await f.killed.promise).toBe('TERM');
  } finally {
    live.close(f.options.agent);
    stop();
  }
});

test('expired grants stop terminal input before the next heartbeat and close before detach', async () => {
  const f = fixture();
  let fresh = true;
  const { live, connect, stop } = listen({ ...f.options, fresh: () => fresh });
  try {
    const client = connect();
    f.start.resolve();
    await client.message;
    fresh = false;
    client.ws.send('echo test\r');
    await client.closed;
    expect(f.entered).toEqual(['close\n']);
    expect(await f.killed.promise).toBe('TERM');
  } finally {
    live.close(f.options.agent);
    stop();
  }
}, 1500);

test('rejects oversized desktop and terminal input before encoding', () => {
  const frame = new ArrayBuffer(262144);
  expect(() => liveWire(true, () => undefined).encode(frame)).toThrow();
  expect(() => liveWire(false, () => undefined).encode('€'.repeat(90000))).toThrow();
});

test('saving live settings and stopping require a fresh passkey', async () => {
  const clock = createManualClock(new Date());
  const dataDir = mkdtempSync(join(tmpdir(), 'live-settings-'));
  const origin = 'https://bot.example.com';
  const config = {
    dataDir,
    publicOrigin: origin,
    secretsDir: join(dataDir, 'secrets'),
  };
  let setupToken = '';
  const logger = createLogger({
    clock,
    level: 'info',
    write: (line) => {
      setupToken = (JSON.parse(line) as { setupToken?: string }).setupToken ?? setupToken;
    },
  });
  const { db } = startDatabase({
    dataDir,
    migrationsDir: join(import.meta.dir, '../../../../migrations'),
    clock,
  });
  try {
    const { app } = startServerApp({ config, db, logger, clock });
    const owner = createBrowser(app, { origin });
    const phone = createSoftAuthenticator({ origin, rpId: 'bot.example.com' });
    await registerPasskey(owner, phone, { setupToken, name: 'Test' });
    const cookie =
      owner
        .setCookieHeaders()
        .find((line) => line.includes('session_token'))
        ?.split(';')[0] ?? '';
    const url = '/api/live/taube/settings';
    const initial = (await (await owner.get(url)).json()) as Record<string, unknown>;
    await owner.post('/api/agents', { name: 'Mira', backend: 'codex' });
    expect(JSON.parse(readFileSync(join(dataDir, 'skills', 'mira', 'live.json'), 'utf8'))).toEqual(
      initial,
    );
    expect(initial).toMatchObject({ computer: true, browser: false });
    const policy = () =>
      JSON.parse(readFileSync(join(dataDir, 'skills', 'taube', 'live.json'), 'utf8'));
    const save = (changes: object = { computer: false }) =>
      app.request(url, {
        method: 'PUT',
        headers: { origin, cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ ...initial, ...changes }),
      });
    const stop = (input: object) => owner.post('/api/live/taube/stop', input);
    expect((await stop({ startId: 1 })).status).toBe(403);
    expect((await save()).status).toBe(403);
    expect(policy().computer).toBe(true);
    const options = await owner.post('/api/live-auth/options', {});
    const proof = await phone.authenticate((await options.json()) as { challenge: string });
    expect((await owner.post('/api/live-auth/verify', proof)).status).toBe(200);
    expect(await (await owner.get('/api/live/taube/status')).json()).toEqual({
      running: false,
      authorized: true,
      startId: null,
    });
    expect((await owner.post('/api/live/unknown-agent/stop', { startId: 1 })).status).toBe(404);
    for (const input of [{}, { startId: 0 }, { startId: '1' }, { startId: 1, force: true }])
      expect((await stop(input)).status).toBe(400);
    const stale = await stop({ startId: 1 });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ error: 'changed' });
    expect((await save({ desktop: false, computer: true })).status).toBe(400);
    expect((await save({ computer: 'true' })).status).toBe(400);
    expect((await save()).status).toBe(200);
    expect(await (await owner.get(url)).json()).toMatchObject({ computer: false, browser: false });
    expect(policy().computer).toBe(false);
    expect((await save({ computer: true })).status).toBe(200);
    expect(await (await owner.get(url)).json()).toMatchObject({ computer: true, browser: false });
    expect(policy()).toMatchObject({ computer: true, browser: false });
    expect((await save({ computer: undefined })).status).toBe(200);
    expect(policy().computer).toBe(false);
  } finally {
    db.$client.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
