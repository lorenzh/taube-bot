import { afterEach, describe, expect, it, setSystemTime } from 'bun:test';
import { issueSetupToken } from '@taube-bot/auth/server-domain';
import { sql } from 'drizzle-orm';
import { PASSKEY_RATE_LIMIT } from './auth-routes';
import { registerPasskey, signIn } from './testing/auth-harness';
import { freshServer, serverWithOwner } from './testing/servers';

const MINUTE = 60_000;
const DAY = 86_400_000;
const EDGE_SUBNET = '172.21.0.0/16';
const NGINX = '172.21.0.2';

afterEach(() => setSystemTime());

type Server = ReturnType<typeof freshServer>;

/** Better Auth's challenge rows; the API offers no view of them. */
const verificationRows = (server: Server) =>
  server.db.all<Record<string, unknown>>(sql`SELECT * FROM auth_verification`);

interface Listed {
  readonly id: string;
  readonly credentialID: string;
  readonly name: string;
}

const passkeysOf = async (browser: ReturnType<Server['browser']>) =>
  (await (await browser.get('/api/auth/passkey/list-user-passkeys')).json()) as Listed[];

const devicesOf = async (browser: ReturnType<Server['browser']>) =>
  (await (await browser.get('/api/auth/devices')).json()) as { passkeyName: string | null }[];

describe('auth hardening: stored data', () => {
  it('§11.4: an expired login challenge is gone once the next one is issued', async () => {
    const server = freshServer();
    await server.browser().get('/api/auth/passkey/generate-authenticate-options');
    server.advance(6 * MINUTE);

    await server.browser().get('/api/auth/passkey/generate-authenticate-options');

    expect(verificationRows(server)).toHaveLength(1);
  });

  it('§11.4: no row holds the plain setup token after registration options are issued', async () => {
    const server = freshServer();

    const options = await server
      .browser()
      .get(`/api/auth/passkey/generate-register-options?context=${server.setupToken}`);

    expect(options.status).toBe(200);
    const stored = JSON.stringify(verificationRows(server));
    expect(stored).not.toContain(server.setupToken);
  });

  it('§11.4: a registration whose credential claims the ID of another passkey links its session to the new passkey', async () => {
    const server = await serverWithOwner();
    const [phone] = await passkeysOf(server.owner);
    const { token } = issueSetupToken({ db: server.db, clock: server.clock });
    const intruder = server.browser('192.0.2.50');
    const claimed = phone?.credentialID ?? '';

    const registered = await registerPasskey(intruder, server.authenticator(), {
      setupToken: token,
      name: 'Tablet',
      tamper: (credential) => ({ ...credential, id: claimed, rawId: claimed }),
    });
    await server.owner.delete(`/api/auth/passkeys/${phone?.id ?? ''}`);

    expect(registered.status).toBe(200);
    expect(await devicesOf(intruder)).toEqual([expect.objectContaining({ passkeyName: 'Tablet' })]);
    const added = server.auth.securityLog
      .latest(10)
      .filter(({ event }) => event === 'passkey-added')
      .map(({ passkeyName }) => passkeyName);
    expect(added).toEqual(['Tablet', 'Pixel 7']);
  });

  it('§11.4: two first registrations at the same time both get their options', async () => {
    const server = freshServer();
    const query = `/api/auth/passkey/generate-register-options?context=${server.setupToken}`;

    const responses = await Promise.all([
      server.browser().get(query),
      server.browser('198.51.100.4').get(query),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([200, 200]);
  });
});

describe('auth hardening: ceremonies', () => {
  it('§11.4: refuses a passkey registered without user verification', async () => {
    const server = freshServer();

    const response = await registerPasskey(server.browser(), server.authenticator(false), {
      setupToken: server.setupToken,
      name: 'Security key without PIN',
    });

    expect(response.status).toBe(400);
    expect(server.auth.passkeys.count()).toBe(0);
  });

  it('§11.4: refuses a login without user verification', async () => {
    const server = await serverWithOwner();
    server.phone.skipVerification();

    const response = await signIn(server.browser('198.51.100.4'), server.phone);

    expect(response.status).toBe(400);
  });

  it('§11.4: answers every auth route with Cache-Control: no-store', async () => {
    const server = await serverWithOwner();

    const responses = await Promise.all([
      server.owner.get('/api/auth/setup'),
      server.owner.get('/api/auth/devices'),
      server.browser().get('/api/auth/devices'),
      server.owner.get('/api/auth/passkey/generate-authenticate-options'),
      server.owner.get('/api/auth/get-session'),
    ]);

    expect(responses.map((response) => response.headers.get('cache-control'))).toEqual(
      Array.from({ length: 5 }, () => 'no-store'),
    );
  });
});

describe('auth hardening: sessions and network', () => {
  it('§11.4: a used session slides and ends after 30 days without use', async () => {
    const server = await serverWithOwner();
    server.advance(20 * DAY);
    expect((await server.owner.get('/api/auth/devices')).status).toBe(200);
    server.advance(20 * DAY);
    expect((await server.owner.get('/api/auth/devices')).status).toBe(200);

    server.advance(30 * DAY + MINUTE);

    expect((await server.owner.get('/api/auth/devices')).status).toBe(401);
  });

  it('§11.5: on http://localhost the session cookie is HttpOnly and SameSite=Strict without Secure', async () => {
    const server = await serverWithOwner({ publicOrigin: 'http://localhost:4200' });

    const cookie = server.owner.setCookieHeaders().find((line) => line.includes('session_token'));

    expect(cookie).toStartWith('better-auth.session_token=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).not.toContain('Secure');
  });

  it('§11.5: logs the address nginx forwards, and only from the edge network', async () => {
    const server = freshServer({ edgeSubnet: EDGE_SUBNET });
    const forwarded = { 'x-forwarded-for': '10.0.0.1, 203.0.113.9' };
    const failLogin = (address: string) =>
      server.browser(address, forwarded).post('/api/auth/passkey/verify-authentication', {
        response: { id: 'unknown', rawId: 'unknown', type: 'public-key', response: {} },
      });

    await failLogin(NGINX);
    await failLogin('198.51.100.4');

    const addresses = server.auth.securityLog.latest(2).map(({ ipAddress }) => ipAddress);
    expect(addresses).toEqual(['198.51.100.4', '203.0.113.9']);
  });

  it('§11.4: counts IPv6 clients of one /64 network against one rate limit', async () => {
    const server = freshServer();
    for (let request = 0; request < PASSKEY_RATE_LIMIT.limit; request += 1) {
      await server
        .browser(`2001:db8:1:2::${(request + 1).toString(16)}`)
        .get('/api/auth/passkey/generate-authenticate-options');
    }

    const sameNetwork = await server
      .browser('2001:db8:1:2:ffff::1')
      .get('/api/auth/passkey/generate-authenticate-options');
    const otherNetwork = await server
      .browser('2001:db8:1:3::1')
      .get('/api/auth/passkey/generate-authenticate-options');

    expect(sameNetwork.status).toBe(429);
    expect(otherNetwork.status).toBe(200);
  });
});
