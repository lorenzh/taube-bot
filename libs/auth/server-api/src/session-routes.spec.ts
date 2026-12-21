import { afterEach, describe, expect, it, setSystemTime } from 'bun:test';
import { PASSKEY_RATE_LIMIT } from './auth-routes';
import { registerPasskey, signIn } from './testing/auth-harness';
import { serverWithOwner } from './testing/servers';

/** Owner with a second passkey on a laptop, signed in there as `laptop`. */
async function ownerWithLaptop() {
  const server = await serverWithOwner();
  const laptopKey = server.authenticator();
  await registerPasskey(server.owner, laptopKey, { name: 'Laptop' });
  const laptop = server.browser('198.51.100.4');
  const login = await signIn(laptop, laptopKey);
  if (login.status !== 200) throw new Error(`login failed: ${login.status}`);
  const passkeys = (await (
    await server.owner.get('/api/auth/passkey/list-user-passkeys')
  ).json()) as {
    id: string;
    name: string;
  }[];
  const laptopPasskey = passkeys.find(({ name }) => name === 'Laptop');
  return { ...server, laptop, laptopKey, laptopPasskeyId: laptopPasskey?.id ?? '' };
}

afterEach(() => setSystemTime());

describe('auth routes: sessions', () => {
  it('§11.4: signs in with a registered passkey', async () => {
    const server = await serverWithOwner();
    const laptop = server.browser('198.51.100.4');

    const response = await signIn(laptop, server.phone);

    expect(response.status).toBe(200);
    expect((await laptop.get('/api/auth/devices')).status).toBe(200);
  });

  it('§11.5: the session cookie is Secure, HttpOnly and SameSite=Strict', async () => {
    const server = await serverWithOwner();
    const laptop = server.browser('198.51.100.4');

    await signIn(laptop, server.phone);

    const sessionCookie = laptop.setCookieHeaders().find((line) => line.includes('session_token'));
    expect(sessionCookie).toContain('Secure');
    expect(sessionCookie).toContain('HttpOnly');
    expect(sessionCookie).toContain('SameSite=Strict');
  });

  it('§11.4: removing a passkey ends its sessions', async () => {
    const server = await ownerWithLaptop();

    const removed = await server.owner.delete(`/api/auth/passkeys/${server.laptopPasskeyId}`);

    expect(removed.status).toBe(204);
    expect((await server.laptop.get('/api/auth/devices')).status).toBe(401);
    expect((await server.owner.get('/api/auth/devices')).status).toBe(200);
  });

  it('§11.4: the last passkey cannot be removed', async () => {
    const server = await serverWithOwner();
    const [passkey] = (await (
      await server.owner.get('/api/auth/passkey/list-user-passkeys')
    ).json()) as {
      id: string;
    }[];

    const response = await server.owner.delete(`/api/auth/passkeys/${passkey?.id ?? ''}`);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: 'auth.last-passkey' });
  });

  it('§11.4: lists the devices and signs out one of them', async () => {
    const server = await ownerWithLaptop();
    const devices = (await (await server.owner.get('/api/auth/devices')).json()) as {
      id: string;
      current: boolean;
      passkeyName: string | null;
    }[];
    const laptopDevice = devices.find(({ passkeyName }) => passkeyName === 'Laptop');

    const response = await server.owner.delete(`/api/auth/devices/${laptopDevice?.id ?? ''}`);

    expect(devices.map(({ current }) => current).sort()).toEqual([false, true]);
    expect(response.status).toBe(204);
    expect((await server.laptop.get('/api/auth/devices')).status).toBe(401);
  });

  it('§11.4: signs out all devices', async () => {
    const server = await ownerWithLaptop();

    await server.owner.delete('/api/auth/devices');

    expect((await server.owner.get('/api/auth/devices')).status).toBe(401);
    expect((await server.laptop.get('/api/auth/devices')).status).toBe(401);
  });

  it('§11.4: refuses the device list without a session', async () => {
    const server = await serverWithOwner();

    const response = await server.browser().get('/api/auth/devices');

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ code: 'auth.unauthenticated' });
  });
});

describe('auth routes: security log and rate limit', () => {
  it('§11.4: the security log records login, failed attempt, passkey added and removed', async () => {
    const server = await ownerWithLaptop();
    const stranger = server.browser('192.0.2.50');
    await signIn(stranger, server.laptopKey);
    await stranger.post('/api/auth/passkey/verify-authentication', {
      response: {
        id: 'unknown-credential',
        rawId: 'unknown-credential',
        type: 'public-key',
        response: {},
      },
    });
    await server.owner.delete(`/api/auth/passkeys/${server.laptopPasskeyId}`);

    const log = (await (await server.owner.get('/api/auth/security-log')).json()) as {
      event: string;
      ipAddress: string | null;
      passkeyName: string | null;
    }[];

    expect(
      log.map(({ event, ipAddress, passkeyName }) => [event, ipAddress, passkeyName]).reverse(),
    ).toEqual([
      ['setup-token-issued', null, null],
      ['passkey-added', '203.0.113.7', 'Pixel 7'],
      ['passkey-added', '203.0.113.7', 'Laptop'],
      ['login', '198.51.100.4', 'Laptop'],
      ['login', '192.0.2.50', 'Laptop'],
      ['login-failed', '192.0.2.50', null],
      ['passkey-removed', '203.0.113.7', 'Laptop'],
    ]);
  });

  it('§11.4: the security log records a refused registration', async () => {
    const server = await serverWithOwner();

    await registerPasskey(server.browser('192.0.2.50'), server.authenticator(), {
      name: 'Intruder',
    });

    const [latest] = server.auth.securityLog.latest(1);
    expect(latest?.event).toBe('registration-failed');
    expect(latest?.ipAddress).toBe('192.0.2.50');
  });

  it('§11.4: refuses passkey requests over the rate limit', async () => {
    const server = await serverWithOwner();
    const attacker = server.browser('192.0.2.50');
    for (let request = 0; request < PASSKEY_RATE_LIMIT.limit; request += 1) {
      await attacker.get('/api/auth/passkey/generate-authenticate-options');
    }

    const limited = await attacker.get('/api/auth/passkey/generate-authenticate-options');
    const otherClient = await server
      .browser('198.51.100.4')
      .get('/api/auth/passkey/generate-authenticate-options');

    expect(limited.status).toBe(429);
    expect(otherClient.status).toBe(200);
  });
});
