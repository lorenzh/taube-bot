import { afterEach, describe, expect, it, setSystemTime } from 'bun:test';
import { issueSetupToken } from '@taube-bot/auth/server-domain';
import { registerPasskey } from './testing/auth-harness';
import { freshServer, serverWithOwner } from './testing/servers';

const MINUTE = 60_000;

afterEach(() => setSystemTime());

describe('auth routes: setup', () => {
  it('§11.4: the server logs a setup token at start while no passkey exists', () => {
    const server = freshServer();

    const entry = JSON.parse(server.logLines[0] ?? '{}') as Record<string, unknown>;
    expect(entry['level']).toBe('warn');
    expect(entry['expiresAt']).toBe('2026-03-01T10:30:00.000Z');
    expect(server.setupToken.length).toBeGreaterThanOrEqual(32);
  });

  it('§11.4: the server logs no setup token at start once a passkey exists', async () => {
    const server = await serverWithOwner();
    server.logLines.length = 0;

    server.auth.announceSetupToken();

    expect(server.logLines).toEqual([]);
  });

  it('§11.4: registers the first passkey with the setup token and signs in', async () => {
    const server = await serverWithOwner();

    expect((await server.owner.get('/api/auth/setup')).status).toBe(200);
    expect(await (await server.owner.get('/api/auth/setup')).json()).toEqual({
      setupRequired: false,
    });
    expect((await server.owner.get('/api/auth/devices')).status).toBe(200);
  });

  it('§11.4: the app sees that setup is required before the first passkey', async () => {
    const server = freshServer();

    const response = await server.browser().get('/api/auth/setup');

    expect(await response.json()).toEqual({ setupRequired: true });
  });

  it('§11.4: refuses registration without a setup token while no passkey exists', async () => {
    const server = freshServer();

    const response = await registerPasskey(server.browser(), server.authenticator(), {
      name: 'Pixel 7',
    });

    expect(response.status).toBe(401);
    expect(server.auth.isSetupRequired()).toBe(true);
  });

  it('§11.4: refuses registration with a setup token older than 30 min', async () => {
    const server = freshServer();
    server.clock.advance(30 * MINUTE);

    const response = await registerPasskey(server.browser(), server.authenticator(), {
      setupToken: server.setupToken,
      name: 'Pixel 7',
    });

    expect(response.status).toBe(401);
  });

  it('§11.4: a setup token registers only one passkey', async () => {
    const server = await serverWithOwner();

    const response = await registerPasskey(server.browser(), server.authenticator(), {
      setupToken: server.setupToken,
      name: 'Laptop',
    });

    expect(response.status).toBe(401);
    expect(server.auth.passkeys.count()).toBe(1);
  });

  it('§11.4: a setup token used by two ceremonies at once registers only one passkey', async () => {
    const server = freshServer();
    const first = server.browser();
    const second = server.browser('198.51.100.4');
    const firstOptions = await first.get(
      `/api/auth/passkey/generate-register-options?context=${server.setupToken}`,
    );
    const secondOptions = await second.get(
      `/api/auth/passkey/generate-register-options?context=${server.setupToken}`,
    );
    const verify = async (browser: typeof first, options: Response) =>
      browser.post('/api/auth/passkey/verify-registration', {
        response: await server
          .authenticator()
          .register((await options.json()) as { challenge: string }),
        createSession: true,
      });

    expect((await verify(first, firstOptions)).status).toBe(200);
    expect((await verify(second, secondOptions)).status).toBe(401);
    expect(server.auth.passkeys.count()).toBe(1);
  });

  it('§11.4: refuses registration without a session after the first passkey', async () => {
    const server = await serverWithOwner();

    const response = await registerPasskey(server.browser(), server.authenticator(), {
      name: 'Laptop',
    });

    expect(response.status).toBe(401);
  });

  it('§11.4: a signed-in session adds a further passkey', async () => {
    const server = await serverWithOwner();

    const response = await registerPasskey(server.owner, server.authenticator(), {
      name: 'Laptop',
    });

    expect(response.status).toBe(200);
    expect(server.auth.passkeys.count()).toBe(2);
  });

  it('§11.4: a recovery token from taube-bot-admin registers a passkey without a session', async () => {
    const server = await serverWithOwner();
    const { token } = issueSetupToken({ db: server.db, clock: server.clock });

    const response = await registerPasskey(server.browser(), server.authenticator(), {
      setupToken: token,
      name: 'New phone',
    });

    expect(response.status).toBe(200);
    expect(server.auth.passkeys.count()).toBe(2);
  });
});
