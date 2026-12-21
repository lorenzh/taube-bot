import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { RegistrationResponseJSON } from '@simplewebauthn/browser';
import { AUTH_CLIENT_ERROR } from '../auth-client-error.constants';
import { PasskeyCeremonies } from './passkey-ceremonies';
import { WEBAUTHN_BROWSER, type WebAuthnBrowser } from './webauthn';

const OPTIONS = { challenge: 'c1' };
const CREDENTIAL = { id: 'cred1', type: 'public-key' };

function setup(overrides: Partial<WebAuthnBrowser> = {}) {
  const webauthn = {
    supported: () => true,
    startAuthentication: vi.fn(() => Promise.resolve(CREDENTIAL)),
    startRegistration: vi.fn(() => Promise.resolve(CREDENTIAL)),
    ...overrides,
  } as unknown as WebAuthnBrowser;
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: WEBAUTHN_BROWSER, useValue: webauthn },
    ],
  });
  return {
    ceremonies: TestBed.inject(PasskeyCeremonies),
    http: TestBed.inject(HttpTestingController),
    webauthn,
  };
}

/** Lets the pending promise chain run until the next request is open. */
const nextTick = () => new Promise((resolve) => setTimeout(resolve));

describe('PasskeyCeremonies', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('§11.4: signs in with the passkey the authenticator offers', async () => {
    const { ceremonies, http, webauthn } = setup();

    const result = ceremonies.signIn();
    http.expectOne('/api/auth/passkey/generate-authenticate-options').flush(OPTIONS);
    await nextTick();
    const verify = http.expectOne('/api/auth/passkey/verify-authentication');
    verify.flush({ token: 't' });

    expect(webauthn.startAuthentication).toHaveBeenCalledWith({ optionsJSON: OPTIONS });
    expect(verify.request.body).toEqual({ response: CREDENTIAL });
    expect(await result).toEqual({ ok: true, value: undefined });
  });

  it('§11.4: dismissing the prompt sends nothing to the server', async () => {
    const { ceremonies, http } = setup({
      startAuthentication: () => Promise.reject(new DOMException('dismissed', 'NotAllowedError')),
    });

    const result = ceremonies.signIn();
    http.expectOne('/api/auth/passkey/generate-authenticate-options').flush(OPTIONS);

    expect(await result).toEqual({ ok: false, code: AUTH_CLIENT_ERROR.cancelled });
    http.expectNone('/api/auth/passkey/verify-authentication');
  });

  it('§11.4: the first passkey is registered with the setup token and signs this device in', async () => {
    const { ceremonies, http, webauthn } = setup();

    const result = ceremonies.register({
      name: 'Pixel 7',
      setupToken: 'token-1',
      createSession: true,
    });
    const options = http.expectOne(
      (request) => request.url === '/api/auth/passkey/generate-register-options',
    );
    options.flush(OPTIONS);
    await nextTick();
    const verify = http.expectOne('/api/auth/passkey/verify-registration');
    verify.flush({ passkey: {} });

    expect(options.request.params.get('context')).toBe('token-1');
    expect(options.request.params.get('name')).toBe('Pixel 7');
    expect(webauthn.startRegistration).toHaveBeenCalledWith({ optionsJSON: OPTIONS });
    expect(verify.request.body).toEqual({
      response: CREDENTIAL as unknown as RegistrationResponseJSON,
      name: 'Pixel 7',
      createSession: true,
    });
    expect((await result).ok).toBe(true);
  });

  it('§11.4: a signed-in device adds a passkey without a setup token and keeps its session', async () => {
    const { ceremonies, http } = setup();

    const result = ceremonies.register({ name: 'Laptop', createSession: false });
    const options = http.expectOne(
      (request) => request.url === '/api/auth/passkey/generate-register-options',
    );
    options.flush(OPTIONS);
    await nextTick();
    const verify = http.expectOne('/api/auth/passkey/verify-registration');
    verify.flush({ passkey: {} });

    expect(options.request.params.has('context')).toBe(false);
    expect(verify.request.body).toEqual({ response: CREDENTIAL, name: 'Laptop' });
    expect((await result).ok).toBe(true);
  });

  it('§11.4: a browser without WebAuthn cannot sign in', async () => {
    const { ceremonies, http } = setup({ supported: () => false });

    const result = await ceremonies.signIn();

    expect(result).toEqual({ ok: false, code: AUTH_CLIENT_ERROR.unsupported });
    http.expectNone('/api/auth/passkey/generate-authenticate-options');
  });

  it('§11.4: an authenticator that holds the passkey already says so', async () => {
    const { WebAuthnError } = await import('@simplewebauthn/browser');
    const { ceremonies, http } = setup({
      startRegistration: () =>
        Promise.reject(
          new WebAuthnError({
            message: 'registered',
            code: 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED',
            cause: new Error('InvalidStateError'),
          }),
        ),
    });

    const result = ceremonies.register({ name: 'Laptop', createSession: false });
    http.expectOne((request) => request.url.endsWith('generate-register-options')).flush(OPTIONS);

    expect(await result).toEqual({ ok: false, code: AUTH_CLIENT_ERROR.alreadyRegistered });
  });
});
