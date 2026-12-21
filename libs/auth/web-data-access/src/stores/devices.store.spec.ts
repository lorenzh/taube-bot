import { TestBed } from '@angular/core/testing';
import type { Device } from '@taube-bot/auth/contracts';
import { err, ok } from '@taube-bot/shared/contracts';
import { AuthApi } from '../api/auth-api';
import { DevicesStore } from './devices.store';
import { SessionStore } from './session.store';

const base = {
  signedInAt: '2026-03-01T10:00:00.000Z',
  lastActiveAt: '2026-03-01T11:00:00.000Z',
  expiresAt: '2026-03-31T11:00:00.000Z',
  userAgent: null,
  ipAddress: null,
  passkeyName: 'Pixel 7',
};
const THIS_DEVICE: Device = { ...base, id: 'd1', current: true };
const OTHER_DEVICE: Device = { ...base, id: 'd2', current: false };

function setup(lists: Device[][], api: Partial<AuthApi> = {}) {
  const listDevices = vi.fn();
  for (const list of lists) listDevices.mockResolvedValueOnce(ok(list));
  TestBed.configureTestingModule({
    providers: [{ provide: AuthApi, useValue: { listDevices, ...api } }],
  });
  return { store: TestBed.inject(DevicesStore), session: TestBed.inject(SessionStore) };
}

describe('DevicesStore', () => {
  it('§11.4: lists the signed-in devices', async () => {
    const { store } = setup([[THIS_DEVICE, OTHER_DEVICE]]);

    await store.load();

    expect(store.devices().map(({ id }) => id)).toEqual(['d1', 'd2']);
  });

  it('§11.4: signing out another device keeps this one signed in', async () => {
    const signOutDevice = vi.fn().mockResolvedValue(ok({}));
    const { store, session } = setup([[THIS_DEVICE, OTHER_DEVICE], [THIS_DEVICE]], {
      signOutDevice,
      hasSession: () => Promise.resolve(ok(true)),
    });
    await session.check();
    await store.load();

    await store.signOut('d2');

    expect(signOutDevice).toHaveBeenCalledWith('d2');
    expect(store.devices().map(({ id }) => id)).toEqual(['d1']);
    expect(session.status()).toBe('signed-in');
  });

  it('§11.4: signing out this device ends its session in the app', async () => {
    const { store, session } = setup([[THIS_DEVICE, OTHER_DEVICE]], {
      signOutDevice: () => Promise.resolve(ok({})),
    });
    await store.load();

    await store.signOut('d1');

    expect(session.status()).toBe('signed-out');
  });

  it('§11.4: "Alle abmelden" ends this session too', async () => {
    const signOutAllDevices = vi.fn().mockResolvedValue(ok({}));
    const { store, session } = setup([[THIS_DEVICE, OTHER_DEVICE]], { signOutAllDevices });
    await store.load();

    await store.signOutAll();

    expect(signOutAllDevices).toHaveBeenCalled();
    expect(session.status()).toBe('signed-out');
  });

  it('§11.4: a device that is gone already shows its code and keeps the list', async () => {
    const { store } = setup([[THIS_DEVICE, OTHER_DEVICE], [THIS_DEVICE]], {
      signOutDevice: () => Promise.resolve(err('auth.device-not-found')),
    });
    await store.load();

    await store.signOut('d2');

    expect(store.failure()).toBe('auth.device-not-found');
  });

  it('§11.4: a second sign-out while the first is running is ignored', async () => {
    let finish: (outcome: ReturnType<typeof ok<void>>) => void = () => undefined;
    const signOutDevice = vi.fn(
      () => new Promise<ReturnType<typeof ok<void>>>((resolve) => (finish = resolve)),
    );
    const signOutAllDevices = vi.fn();
    const { store } = setup([[THIS_DEVICE, OTHER_DEVICE], [THIS_DEVICE]], {
      signOutDevice,
      signOutAllDevices,
    });
    await store.load();

    const first = store.signOut('d2');
    await store.signOutAll();
    finish(ok(undefined));
    await first;

    expect(signOutAllDevices).not.toHaveBeenCalled();
    expect(store.devices()).toEqual([THIS_DEVICE]);
  });
});
