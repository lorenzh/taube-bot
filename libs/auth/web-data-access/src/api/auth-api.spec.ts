import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AUTH_CLIENT_ERROR } from '../auth-client-error.constants';
import { AuthApi } from './auth-api';

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { api: TestBed.inject(AuthApi), http: TestBed.inject(HttpTestingController) };
}

const PASSKEY = { id: 'pk1', name: 'Pixel 7', createdAt: '2026-03-01T10:00:00.000Z' };

describe('AuthApi', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('§11.4: asks whether the setup page is needed', async () => {
    const { api, http } = setup();

    const result = api.setupStatus();
    http.expectOne('/api/auth/setup').flush({ setupRequired: true });

    expect(await result).toEqual({ ok: true, value: { setupRequired: true } });
  });

  it('§11.4: has a session when Better Auth answers with one, none when it answers null', async () => {
    const { api, http } = setup();

    const signedIn = api.hasSession();
    http.expectOne('/api/auth/get-session').flush({ session: { id: 's1' }, user: { id: 'u1' } });
    const signedOut = api.hasSession();
    http.expectOne('/api/auth/get-session').flush(null);

    expect(await signedIn).toEqual({ ok: true, value: true });
    expect(await signedOut).toEqual({ ok: true, value: false });
  });

  it('§11.4: lists the passkeys and reads only what the app shows', async () => {
    const { api, http } = setup();

    const result = api.listPasskeys();
    http
      .expectOne('/api/auth/passkey/list-user-passkeys')
      .flush([{ ...PASSKEY, publicKey: 'AAAA', counter: 3 }]);

    expect(await result).toEqual({ ok: true, value: [PASSKEY] });
  });

  it('§11.4: removes a passkey through the own route that guards the last one', async () => {
    const { api, http } = setup();

    const result = api.removePasskey('pk1');
    const request = http.expectOne('/api/auth/passkeys/pk1');
    request.flush({ code: 'auth.last-passkey' }, { status: 409, statusText: 'Conflict' });

    expect(request.request.method).toBe('DELETE');
    expect(await result).toEqual({ ok: false, code: 'auth.last-passkey' });
  });

  it('§11.4: renames a passkey', async () => {
    const { api, http } = setup();

    const result = api.renamePasskey('pk1', 'Laptop');
    const request = http.expectOne('/api/auth/passkey/update-passkey');
    request.flush({ passkey: PASSKEY });

    expect(request.request.body).toEqual({ id: 'pk1', name: 'Laptop' });
    expect((await result).ok).toBe(true);
  });

  it('§11.4: lists the devices with the current one marked', async () => {
    const { api, http } = setup();
    const device = {
      id: 'd1',
      signedInAt: '2026-03-01T10:00:00.000Z',
      lastActiveAt: '2026-03-01T11:00:00.000Z',
      expiresAt: '2026-03-31T11:00:00.000Z',
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/120.0.0.0 Mobile Safari/537.36',
      ipAddress: '203.0.113.7',
      passkeyName: 'Pixel 7',
      current: true,
    };

    const result = api.listDevices();
    http.expectOne('/api/auth/devices').flush([device]);

    expect(await result).toEqual({ ok: true, value: [device] });
  });

  it('§11.4: signs out one device and all devices', async () => {
    const { api, http } = setup();

    const one = api.signOutDevice('d1');
    const request = http.expectOne('/api/auth/devices/d1');
    request.flush(null, { status: 204, statusText: 'No Content' });
    const all = api.signOutAllDevices();
    http.expectOne('/api/auth/devices').flush(null, { status: 204, statusText: 'No Content' });

    expect(request.request.method).toBe('DELETE');
    expect((await one).ok).toBe(true);
    expect((await all).ok).toBe(true);
  });

  it('§11.4: an answer in the wrong shape is refused where it enters the app', async () => {
    const { api, http } = setup();

    const result = api.listDevices();
    http.expectOne('/api/auth/devices').flush([{ id: 'd1' }]);

    expect(await result).toEqual({ ok: false, code: 'shared.invalid-input' });
  });

  it('§11.4: maps a server that does not answer and a rate limit to client codes', async () => {
    const { api, http } = setup();

    const offline = api.setupStatus();
    http.expectOne('/api/auth/setup').error(new ProgressEvent('error'));
    const limited = api.authenticationOptions();
    http
      .expectOne('/api/auth/passkey/generate-authenticate-options')
      .flush({ code: 'server-kit.rate-limited' }, { status: 429, statusText: 'Too Many' });

    expect(await offline).toEqual({ ok: false, code: AUTH_CLIENT_ERROR.network });
    expect(await limited).toEqual({ ok: false, code: AUTH_CLIENT_ERROR.rateLimited });
  });
});
