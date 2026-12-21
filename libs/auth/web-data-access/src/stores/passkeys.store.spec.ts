import { TestBed } from '@angular/core/testing';
import type { Passkey } from '@taube-bot/auth/contracts';
import { err, ok } from '@taube-bot/shared/contracts';
import { AuthApi } from '../api/auth-api';
import { AUTH_CLIENT_ERROR } from '../auth-client-error.constants';
import { PasskeyCeremonies } from '../ceremony/passkey-ceremonies';
import { PasskeysStore } from './passkeys.store';

const PHONE: Passkey = { id: 'pk1', name: 'Pixel 7', createdAt: '2026-03-01T10:00:00.000Z' };
const LAPTOP: Passkey = { id: 'pk2', name: 'Laptop', createdAt: '2026-03-02T10:00:00.000Z' };

function setup(
  passkeys: Passkey[][],
  api: Partial<AuthApi> = {},
  ceremonies: Partial<PasskeyCeremonies> = {},
) {
  const listPasskeys = vi.fn();
  for (const list of passkeys) listPasskeys.mockResolvedValueOnce(ok(list));
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthApi, useValue: { listPasskeys, ...api } },
      { provide: PasskeyCeremonies, useValue: ceremonies },
    ],
  });
  return TestBed.inject(PasskeysStore);
}

describe('PasskeysStore', () => {
  it('§11.4: recommends a second passkey while there is only one, which cannot be removed', async () => {
    const store = setup([[PHONE]]);

    await store.load();

    expect(store.passkeys().map(({ name }) => name)).toEqual(['Pixel 7']);
    expect(store.recommendSecond()).toBe(true);
    expect(store.removable()).toBe(false);
  });

  it('§11.4: with two passkeys either one can be removed', async () => {
    const store = setup([[PHONE, LAPTOP]]);

    await store.load();

    expect(store.recommendSecond()).toBe(false);
    expect(store.removable()).toBe(true);
  });

  it('§11.4: adds a passkey from a signed-in session, without a setup token, and lists it', async () => {
    const register = vi.fn().mockResolvedValue(ok(undefined));
    const store = setup([[PHONE], [PHONE, LAPTOP]], {}, { register });
    await store.load();

    await store.add('Laptop');

    expect(register).toHaveBeenCalledWith({ name: 'Laptop', createSession: false });
    expect(store.passkeys().map(({ name }) => name)).toEqual(['Pixel 7', 'Laptop']);
  });

  it('§11.4: a dismissed prompt adds nothing and says why', async () => {
    const store = setup(
      [[PHONE]],
      {},
      {
        register: () => Promise.resolve(err(AUTH_CLIENT_ERROR.cancelled)),
      },
    );
    await store.load();

    await store.add('Laptop');

    expect(store.failure()).toBe(AUTH_CLIENT_ERROR.cancelled);
    expect(store.passkeys()).toHaveLength(1);
  });

  it('§11.4: renames a passkey and shows the new name', async () => {
    const renamePasskey = vi.fn().mockResolvedValue(ok({}));
    const store = setup(
      [
        [PHONE, LAPTOP],
        [PHONE, { ...LAPTOP, name: 'Work laptop' }],
      ],
      {
        renamePasskey,
      },
    );
    await store.load();

    await store.rename('pk2', 'Work laptop');

    expect(renamePasskey).toHaveBeenCalledWith('pk2', 'Work laptop');
    expect(store.passkeys().map(({ name }) => name)).toEqual(['Pixel 7', 'Work laptop']);
  });

  it('§11.4: removes a passkey and lists what is left', async () => {
    const removePasskey = vi.fn().mockResolvedValue(ok({}));
    const store = setup([[PHONE, LAPTOP], [PHONE]], { removePasskey });
    await store.load();

    await store.remove('pk2');

    expect(removePasskey).toHaveBeenCalledWith('pk2');
    expect(store.passkeys().map(({ id }) => id)).toEqual(['pk1']);
  });

  it('§11.4: the server refuses to remove the last passkey, and the list stays', async () => {
    const store = setup([[PHONE]], {
      removePasskey: () => Promise.resolve(err('auth.last-passkey')),
    });
    await store.load();

    await store.remove('pk1');

    expect(store.failure()).toBe('auth.last-passkey');
    expect(store.passkeys()).toHaveLength(1);
  });

  it('§11.4: a second change while the first is running is ignored', async () => {
    let finish: (outcome: ReturnType<typeof ok<void>>) => void = () => undefined;
    const removePasskey = vi.fn(
      () => new Promise<ReturnType<typeof ok<void>>>((resolve) => (finish = resolve)),
    );
    const renamePasskey = vi.fn();
    const store = setup([[PHONE, LAPTOP], [PHONE]], { removePasskey, renamePasskey });
    await store.load();

    const removal = store.remove('pk2');
    await store.rename('pk1', 'Other');
    finish(ok(undefined));
    await removal;

    expect(renamePasskey).not.toHaveBeenCalled();
    expect(store.passkeys()).toEqual([PHONE]);
    expect(store.busy()).toBe(false);
  });
});
