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
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startDatabase } from './database';
import { agentDeletionHooks, startServerApp } from './server-app';

const PUBLIC_ORIGIN = 'https://bot.example.com';
let dataDir: string | undefined;
let stopListener: (() => void) | undefined;

afterEach(() => {
  stopListener?.();
  stopListener = undefined;
  if (dataDir !== undefined) rmSync(dataDir, { recursive: true, force: true });
});

/** `vaultKey` writes a synthetic `vault.key`; without it the secrets folder is empty. */
function startServer({ vaultKey = false } = {}) {
  dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-server-'));
  const secretsDir = join(dataDir, 'secrets');
  mkdirSync(secretsDir);
  if (vaultKey) writeFileSync(join(secretsDir, 'vault.key'), `${'07'.repeat(32)}\n`);
  const config = loadConfig({
    TAUBE_BOT_DATA: dataDir,
    TAUBE_BOT_SECRETS: secretsDir,
    PUBLIC_ORIGIN,
  });
  if (!config.ok) throw new Error(config.issues.join('\n'));
  const clock = createManualClock(new Date('2026-03-01T10:00:00.000Z'));
  const logLines: string[] = [];
  const logger = createLogger({ level: 'info', clock, write: (line) => logLines.push(line) });
  const { db } = startDatabase({ ...config.value, clock });
  const { app, agentApi } = startServerApp({ db, config: config.value, clock, logger });
  const setupToken = logLines
    .map((line) => JSON.parse(line) as { setupToken?: string })
    .find((entry) => entry.setupToken !== undefined)?.setupToken;
  return { app, agentApi, clock, setupToken };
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
  it('§11.7: only the owner can inspect backend status or submit fixed commands', async () => {
    const server = startServer();
    const guest = createBrowser(server.app, { origin: PUBLIC_ORIGIN });
    expect((await guest.get('/api/logins')).status).toBe(401);
    expect((await guest.get('/api/logins/targets')).status).toBe(401);
    const { browser } = await signedInBrowser(server);
    const targets = await browser.get('/api/logins/targets');
    expect(targets.headers.get('cache-control')).toBe('no-store');
    expect(await targets.json()).toEqual([]);
    const response = await browser.get('/api/logins');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toMatchObject([
      { backend: 'claude', available: false },
      { backend: 'codex' },
      { backend: 'grok' },
    ]);
    expect(
      (await browser.post('/api/logins', { action: 'start', backend: 'codex', argv: ['sh'] }))
        .status,
    ).toBe(400);
    expect((await browser.post('/api/logins', { action: 'start', backend: 'claude' })).status).toBe(
      409,
    );
  });

  it('§8.2: without a launcher no container token exists, so the agent API refuses every token', async () => {
    const { agentApi } = startServer();

    const response = await agentApi.request('/agent/v1/vault', {
      headers: { authorization: 'Bearer T0ken-that-was-never-issued' },
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: 'agent-api.unauthorized' });
  });

  it('§8.2: the app port does not serve the agent API', async () => {
    const { app } = startServer();

    const response = await app.request('/agent/v1/vault', {
      headers: { authorization: 'Bearer T0ken-that-was-never-issued' },
    });

    expect(response.status).toBe(404);
  });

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

  it('§11.6: only an authenticated session can read push status and never receives the private key', async () => {
    const server = startServer();
    const guest = createBrowser(server.app, { origin: PUBLIC_ORIGIN });
    expect((await guest.get('/api/push')).status).toBe(401);
    const { browser } = await signedInBrowser(server);
    const response = await browser.get('/api/push');
    expect(await response.json()).toEqual({ publicKey: expect.any(String), approvals: false });
  });

  it('§11.3: the settings routes refuse a request without a session', async () => {
    const { app } = startServer();

    const response = await createBrowser(app, { origin: PUBLIC_ORIGIN }).get(
      '/api/settings/server',
    );

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ code: 'auth.unauthenticated' });
  });

  it('§11.4: the chat routes refuse a request without a session', async () => {
    const { app } = startServer();

    const response = await createBrowser(app, { origin: PUBLIC_ORIGIN }).get('/api/chat/taube');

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

  it('§9.4: a sent message waits without a launcher and reaches the WebSocket', async () => {
    const started = startServer();
    const { browser, cookie } = await signedInBrowser(started);
    const client = openSocket(listen(started.app), cookie);
    await until(() => client.messages.length === 1);

    const sent = await browser.post('/api/chat/taube/messages', { content: 'Hallo' });
    const state = await (await browser.get('/api/chat/taube')).json();

    expect(sent.status).toBe(201);
    expect(state).toMatchObject({
      runningRequestId: null,
      waiting: [{ content: 'Hallo' }],
      containersAvailable: false,
    });
    await until(() => client.messages.length === 2);
    expect(client.messages[1]).toMatchObject({
      type: 'chat.entry',
      payload: { agentId: 'taube', status: 'waiting' },
    });
  });

  it('§9.1: a new agent never inherits the chat of a deleted agent with the same name', async () => {
    const started = startServer();
    const { browser } = await signedInBrowser(started);
    await browser.post('/api/agents', { name: 'Mira', backend: 'codex' });
    await browser.post('/api/chat/mira/messages', { content: 'Secret plan' });
    await browser.delete('/api/agents/mira');

    const created = await (
      await browser.post('/api/agents', { name: 'Mira', backend: 'codex' })
    ).json();
    const fresh = await (await browser.get('/api/chat/mira-2/messages')).json();
    const archived = await browser.get('/api/chat/mira/messages');

    expect(created).toMatchObject({ id: 'mira-2' });
    expect(fresh).toEqual({ messages: [], nextBefore: null });
    expect(archived.status).toBe(200);
  });

  it('§1.1: the vault routes refuse a request without a session', async () => {
    const { app } = startServer({ vaultKey: true });

    const response = await createBrowser(app, { origin: PUBLIC_ORIGIN }).get('/api/vault');

    expect(response.status).toBe(401);
  });

  it('§5.4: with vault.key the vault routes answer a signed-in session', async () => {
    const server = startServer({ vaultKey: true });
    const { browser } = await signedInBrowser(server);

    const response = await browser.get('/api/vault');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([]);
  });

  it('§5.4: without vault.key the vault answers vault.key-missing', async () => {
    const server = startServer();
    const { browser } = await signedInBrowser(server);

    const response = await browser.get('/api/vault');

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ code: 'vault.key-missing' });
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

describe('agent deletion hooks', () => {
  it('§9.1: runs the chat first, then container and queue, and the vault hook last', () => {
    const hook = () => ({ onAgentDeleted: () => undefined });
    const [chat, runtime, queue, vault] = [hook(), hook(), hook(), hook()];

    const hooks = agentDeletionHooks({ queue, vault, runtime, chat });

    expect(hooks).toEqual([
      chat.onAgentDeleted,
      runtime.onAgentDeleted,
      queue.onAgentDeleted,
      vault.onAgentDeleted,
    ]);
    expect(hooks.at(-1)).toBe(vault.onAgentDeleted);
  });
});
