// Test helper; not part of the public API. The auth routes on a fresh database.
import { setSystemTime } from 'bun:test';
import { createAuthDomain } from '@taube-bot/auth/server-domain';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { checkOrigin, createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { Hono } from 'hono';
import { join } from 'node:path';
import { createAuthRoutes } from '../auth-routes';
import { createBrowser, type Browser } from './browser';
import { createSoftAuthenticator, type SoftAuthenticator } from './soft-authenticator';

export const PUBLIC_ORIGIN = 'https://bot.example.com';
const START = new Date('2026-03-01T10:00:00.000Z');
const REPO_MIGRATIONS = join(import.meta.dir, '../../../../../migrations');

export interface HarnessOptions {
  readonly publicOrigin?: string;
  readonly edgeSubnet?: string;
}

/**
 * Better Auth reads the system time, so the harness sets it to the manual clock and moves
 * both with `advance`. Spec files reset it with `afterEach(() => setSystemTime())`.
 */
export function createHarness({ publicOrigin = PUBLIC_ORIGIN, edgeSubnet }: HarnessOptions = {}) {
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: REPO_MIGRATIONS });
  const clock = createManualClock(START);
  setSystemTime(START);
  const logLines: string[] = [];
  const logger = createLogger({ level: 'info', clock, write: (line) => logLines.push(line) });
  const auth = createAuthDomain({ db, clock, publicOrigin, logger });
  const app = new Hono();
  app.use(checkOrigin(publicOrigin));
  app.route('/api/auth', createAuthRoutes({ auth, clock, edgeSubnet }));
  const rpId = new URL(publicOrigin).hostname;
  return {
    db,
    clock,
    auth,
    app,
    logLines,
    advance(ms: number) {
      clock.advance(ms);
      setSystemTime(clock.now());
    },
    browser: (address?: string, headers: Record<string, string> = {}): Browser =>
      createBrowser(app, {
        origin: publicOrigin,
        headers,
        ...(address === undefined ? {} : { address }),
      }),
    authenticator: (userVerified = true): SoftAuthenticator =>
      createSoftAuthenticator({ origin: publicOrigin, rpId, userVerified }),
  };
}

/** The setup token the server wrote to its log at start (spec §11.4). */
export function setupTokenFromLog(logLines: readonly string[]): string {
  const line = logLines
    .map((text) => JSON.parse(text) as { setupToken?: string })
    .find((entry) => entry.setupToken);
  if (line?.setupToken === undefined) throw new Error('no setup token in the log');
  return line.setupToken;
}

/** Both steps of a registration ceremony, as the app runs them; answers the first failing response. */
export async function registerPasskey(
  browser: Browser,
  authenticator: SoftAuthenticator,
  {
    setupToken,
    name,
    tamper = (credential) => credential,
  }: {
    setupToken?: string;
    name: string;
    /** Changes the credential before it is sent, as a hostile client could. */
    tamper?: (credential: Record<string, unknown>) => Record<string, unknown>;
  },
): Promise<Response> {
  const query = setupToken === undefined ? '' : `?context=${encodeURIComponent(setupToken)}`;
  const options = await browser.get(`/api/auth/passkey/generate-register-options${query}`);
  if (!options.ok) return options;
  const response = tamper(
    await authenticator.register((await options.json()) as { challenge: string }),
  );
  // Only the first passkey of a device signs it in; a signed-in device keeps its session.
  const createSession = setupToken !== undefined;
  return browser.post('/api/auth/passkey/verify-registration', { response, name, createSession });
}

/** Both steps of a login ceremony with the given (or first) credential of the authenticator. */
export async function signIn(
  browser: Browser,
  authenticator: SoftAuthenticator,
  credentialId?: string,
): Promise<Response> {
  const options = await browser.get('/api/auth/passkey/generate-authenticate-options');
  const response = await authenticator.authenticate(
    (await options.json()) as { challenge: string },
    credentialId,
  );
  return browser.post('/api/auth/passkey/verify-authentication', { response });
}
