import { TestBed } from '@angular/core/testing';
import { err, ok } from '@taube-bot/shared/contracts';
import { AuthApi } from '../api/auth-api';
import { AUTH_CLIENT_ERROR } from '../auth-client-error.constants';
import { PasskeyCeremonies } from '../ceremony/passkey-ceremonies';
import { SessionStore } from './session.store';

function setup({
  api = {},
  ceremonies = {},
}: { api?: Partial<AuthApi>; ceremonies?: Partial<PasskeyCeremonies> } = {}) {
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthApi, useValue: api },
      { provide: PasskeyCeremonies, useValue: ceremonies },
    ],
  });
  return TestBed.inject(SessionStore);
}

describe('SessionStore', () => {
  it('§11.4: knows nothing before the first check', () => {
    expect(setup().status()).toBe('unknown');
  });

  it('§11.4: a valid session cookie means signed in, none means signed out', async () => {
    const hasSession = vi.fn().mockResolvedValueOnce(ok(true)).mockResolvedValueOnce(ok(false));
    const store = setup({ api: { hasSession } });

    await store.check();
    const first = store.status();
    await store.check();

    expect([first, store.status()]).toEqual(['signed-in', 'signed-out']);
  });

  it('§11.4: learns from the server whether the first owner is still to be set up', async () => {
    const store = setup({
      api: { setupStatus: () => Promise.resolve(ok({ setupRequired: true })) },
    });

    await store.loadSetupStatus();

    expect(store.setupRequired()).toBe(true);
  });

  it('§11.4: signing in with a passkey signs this device in', async () => {
    const signIn = vi.fn().mockResolvedValue(ok(undefined));
    const store = setup({ ceremonies: { signIn } });

    await store.signIn();

    expect(store.status()).toBe('signed-in');
    expect(store.failure()).toBeNull();
  });

  it('§11.4: a dismissed passkey prompt leaves the device signed out and says why', async () => {
    const store = setup({
      ceremonies: { signIn: () => Promise.resolve(err(AUTH_CLIENT_ERROR.cancelled)) },
    });

    await store.signIn();

    expect(store.status()).not.toBe('signed-in');
    expect(store.failure()).toBe(AUTH_CLIENT_ERROR.cancelled);
    expect(store.busy()).toBe(false);
  });

  it('§11.4: the setup registers the first passkey with the token and signs in', async () => {
    const register = vi.fn().mockResolvedValue(ok(undefined));
    const store = setup({ ceremonies: { register } });

    await store.registerOwner({ setupToken: 'token-1', name: 'Pixel 7' });

    expect(register).toHaveBeenCalledWith({
      name: 'Pixel 7',
      setupToken: 'token-1',
      createSession: true,
    });
    expect(store.status()).toBe('signed-in');
    expect(store.setupRequired()).toBe(false);
  });

  it('§11.4: a wrong setup token keeps the setup open and shows the code', async () => {
    const store = setup({
      ceremonies: { register: () => Promise.resolve(err('auth.setup-token-invalid')) },
    });

    await store.registerOwner({ setupToken: 'old', name: 'Pixel 7' });

    expect(store.failure()).toBe('auth.setup-token-invalid');
    expect(store.status()).not.toBe('signed-in');
  });

  it('§11.4: a session the server ended signs this device out', async () => {
    const store = setup({ ceremonies: { signIn: () => Promise.resolve(ok(undefined)) } });
    await store.signIn();

    store.expire();

    expect(store.status()).toBe('signed-out');
  });

  it('§11.4: a second sign-in while the first waits for the passkey prompt is ignored', async () => {
    let finish: (outcome: ReturnType<typeof ok<void>>) => void = () => undefined;
    const signIn = vi.fn(
      () => new Promise<ReturnType<typeof ok<void>>>((resolve) => (finish = resolve)),
    );
    const store = setup({ ceremonies: { signIn } });

    const first = store.signIn();
    await store.signIn();
    finish(ok(undefined));
    await first;

    expect(signIn).toHaveBeenCalledTimes(1);
    expect(store.status()).toBe('signed-in');
    expect(store.busy()).toBe(false);
  });

  it('§11.4: a setup that fails after a slow answer leaves the page usable again', async () => {
    let finish: (outcome: ReturnType<typeof err>) => void = () => undefined;
    const register = vi.fn(
      () => new Promise<ReturnType<typeof err>>((resolve) => (finish = resolve)),
    );
    const store = setup({ ceremonies: { register } });

    const first = store.registerOwner({ setupToken: 't', name: 'n' });
    await store.registerOwner({ setupToken: 't', name: 'n' });
    finish(err('auth.setup-token-invalid'));
    await first;

    expect(register).toHaveBeenCalledTimes(1);
    expect(store.busy()).toBe(false);
    expect(store.failure()).toBe('auth.setup-token-invalid');
  });
});
