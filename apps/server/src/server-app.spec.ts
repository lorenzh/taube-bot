import { afterEach, describe, expect, it } from 'bun:test';
import {
  createBrowser,
  createSoftAuthenticator,
  registerPasskey,
} from '@taube-bot/auth/server-api/testing';
import { realtimeWebSocketHandler } from '@taube-bot/platform/realtime/server';
import {
  HEARTBEAT_INTERVAL_MS,
  REALTIME_CLOSE,
  REALTIME_PATH,
} from '@taube-bot/platform/realtime/contracts';
import { createLogger, createManualClock, loadConfig } from '@taube-bot/platform/server-kit';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startDatabase } from './database';
import { startServerApp } from './server-app';

const PUBLIC_ORIGIN = 'https://bot.example.com';
let dataDir: string | undefined;
let stopListener: (() => void) | undefined;

afterEach(() => {
  stopListener?.();
  stopListener = undefined;
  if (dataDir !== undefined) rmSync(dataDir, { recursive: true, force: true });
});

function startServer() {
  dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-server-'));
  const config = loadConfig({ TAUBE_BOT_DATA: dataDir, PUBLIC_ORIGIN });
  if (!config.ok) throw new Error(config.issues.join('\n'));
  const clock = createManualClock(new Date('2026-03-01T10:00:00.000Z'));
  const logLines: string[] = [];
  const logger = createLogger({ level: 'info', clock, write: (line) => logLines.push(line) });
  const { db } = startDatabase({ ...config.value, clock });
  const app = startServerApp({ db, config: config.value, clock, logger });
  const setupToken = logLines
    .map((line) => JSON.parse(line) as { setupToken?: string })
    .find((entry) => entry.setupToken !== undefined)?.setupToken;
  return { app, clock, setupToken };
}

/** The app on a real port, because a WebSocket upgrade needs Bun's server. */
function listen(app: ReturnType<typeof startServer>['app']): string {
  const server = Bun.serve({ port: 0, fetch: app.fetch, websocket: realtimeWebSocketHandler });
  stopListener = () => void server.stop(true);
  return `ws://localhost:${server.port}${REALTIME_PATH}`;
}

async function signedInBrowser({ app, setupToken }: ReturnType<typeof startServer>) {
  const browser = createBrowser(app, { origin: PUBLIC_ORIGIN });
  const passkey = createSoftAuthenticator({ origin: PUBLIC_ORIGIN, rpId: 'bot.example.com' });
  await registerPasskey(browser, passkey, { setupToken: setupToken ?? '', name: 'Pixel 7' });
  const line = browser.setCookieHeaders().find((cookie) => cookie.includes('session_token'));
  return { browser, cookie: line?.split(';')[0] ?? '' };
}

function openSocket(url: string, cookie: string) {
  const headers = { origin: PUBLIC_ORIGIN, cookie };
  const socket = new WebSocket(url, { headers } as unknown as string[]);
  const messages: unknown[] = [];
  socket.addEventListener('message', (event) => messages.push(JSON.parse(String(event.data))));
  const closed = new Promise<number>((resolve) =>
    socket.addEventListener('close', (event) => resolve(event.code)),
  );
  return { messages, closed };
}

const until = async (check: () => boolean) => {
  while (!check()) await Bun.sleep(5);
};

describe('startServerApp', () => {
  it('§11.4: the agents routes refuse a request without a session', async () => {
    const { app } = startServer();

    const response = await createBrowser(app, { origin: PUBLIC_ORIGIN }).get('/api/agents');

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ code: 'auth.unauthenticated' });
  });

  it('§11.4: the agents routes answer a signed-in session', async () => {
    const { app, setupToken } = startServer();
    const browser = createBrowser(app, { origin: PUBLIC_ORIGIN });
    const passkey = createSoftAuthenticator({ origin: PUBLIC_ORIGIN, rpId: 'bot.example.com' });
    await registerPasskey(browser, passkey, { setupToken: setupToken ?? '', name: 'Pixel 7' });

    const response = await browser.get('/api/agents');

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject([{ id: 'taube' }]);
  });

  it('§1.1: the audit routes refuse a request without a session', async () => {
    const { app } = startServer();

    const response = await createBrowser(app, { origin: PUBLIC_ORIGIN }).get('/api/audit');

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ code: 'auth.unauthenticated' });
  });

  it('§6: the audit routes answer a signed-in session', async () => {
    const { app, setupToken } = startServer();
    const browser = createBrowser(app, { origin: PUBLIC_ORIGIN });
    const passkey = createSoftAuthenticator({ origin: PUBLIC_ORIGIN, rpId: 'bot.example.com' });
    await registerPasskey(browser, passkey, { setupToken: setupToken ?? '', name: 'Pixel 7' });

    const response = await browser.get('/api/audit');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ events: [], nextCursor: null });
  });

  it('§11.3: the settings routes refuse a request without a session', async () => {
    const { app } = startServer();

    const response = await createBrowser(app, { origin: PUBLIC_ORIGIN }).get(
      '/api/settings/server',
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ code: 'auth.unauthenticated' });
  });

  it('§11.3, E73: a change saved on one device reaches an open device as settings.changed and is kept', async () => {
    const started = startServer();
    const { browser, cookie } = await signedInBrowser(started);
    const other = openSocket(listen(started.app), cookie);
    await until(() => other.messages.length === 1);

    const saved = await started.app.request(
      `${PUBLIC_ORIGIN}/api/settings/server`,
      {
        method: 'PATCH',
        headers: { origin: PUBLIC_ORIGIN, cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ idleMinutes: 45 }),
      },
      { requestIP: () => ({ address: '203.0.113.7' }) },
    );
    await until(() => other.messages.length === 2);

    expect(saved.status).toBe(200);
    expect(other.messages[1]).toEqual({
      kind: 'event',
      seq: 1,
      type: 'settings.changed',
      payload: {
        idleMinutes: 45,
        maxRunning: 2,
        memoryPerContainerMib: 3072,
        revision: 1,
        updatedAt: started.clock.now().toISOString(),
      },
    });
    const reread = await browser.get('/api/settings/server');
    expect(await reread.json()).toMatchObject({
      settings: { idleMinutes: 45, revision: 1 },
      host: null,
    });
  });

  it('§11.4: the health check stays open', async () => {
    const { app } = startServer();

    const response = await createBrowser(app, { origin: PUBLIC_ORIGIN }).get('/api/health');

    expect(response.status).toBe(200);
  });

  it('§11.5: the WebSocket refuses an upgrade without a session', async () => {
    const { app } = startServer();

    const response = await createBrowser(app, {
      origin: PUBLIC_ORIGIN,
      headers: { upgrade: 'websocket', connection: 'Upgrade' },
    }).get(REALTIME_PATH);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ code: 'realtime.unauthenticated' });
  });

  it('§11.5: a signed-in device opens the WebSocket; signing out closes it at the next heartbeat', async () => {
    const started = startServer();
    const { browser, cookie } = await signedInBrowser(started);
    const client = openSocket(listen(started.app), cookie);
    await until(() => client.messages.length === 1);

    await browser.delete('/api/auth/devices');
    started.clock.advance(HEARTBEAT_INTERVAL_MS);

    expect(await client.closed).toBe(REALTIME_CLOSE.sessionEnded);
    expect(client.messages).toEqual([{ kind: 'hello', stream: expect.any(String), seq: 0 }]);
  });
});
