import { afterEach, describe, expect, it } from 'bun:test';
import {
  createBrowser,
  createSoftAuthenticator,
  registerPasskey,
} from '@taube-bot/auth/server-api/testing';
import { createLogger, createManualClock, loadConfig } from '@taube-bot/platform/server-kit';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startDatabase } from './database';
import { startServerApp } from './server-app';

const PUBLIC_ORIGIN = 'https://bot.example.com';
let dataDir: string | undefined;

afterEach(() => {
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
  return { app, setupToken };
}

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

  it('§11.4: the health check stays open', async () => {
    const { app } = startServer();

    const response = await createBrowser(app, { origin: PUBLIC_ORIGIN }).get('/api/health');

    expect(response.status).toBe(200);
  });
});
