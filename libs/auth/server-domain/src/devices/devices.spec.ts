import { describe, expect, it } from 'bun:test';
import { createManualClock } from '@taube-bot/platform/server-kit';
import { createTestDatabase } from '../testing/test-database';
import { insertPasskey, insertSession, insertUser } from '../testing/test-rows';
import { createDevices } from './devices';

const NOW = new Date('2026-03-10T10:00:00.000Z');
const DAY = 86_400_000;

function setup() {
  const db = createTestDatabase();
  const clock = createManualClock(NOW);
  const userId = insertUser(db);
  insertPasskey(db, { id: 'pk-phone', userId, credentialId: 'cred-phone', name: 'Pixel 7' });
  insertSession(db, { id: 's-phone', userId, credentialId: 'cred-phone', createdAt: NOW });
  insertSession(db, {
    id: 's-laptop',
    userId,
    credentialId: 'cred-phone',
    createdAt: new Date(NOW.getTime() + 1),
  });
  return { db, clock, userId, devices: createDevices({ db, clock }) };
}

describe('createDevices', () => {
  it('§11.4: lists the signed-in devices with the passkey that signed them in', () => {
    const { devices, userId } = setup();

    const list = devices.list(userId, 's-laptop');

    expect(list.map(({ id, current, passkeyName }) => ({ id, current, passkeyName }))).toEqual([
      { id: 's-phone', current: false, passkeyName: 'Pixel 7' },
      { id: 's-laptop', current: true, passkeyName: 'Pixel 7' },
    ]);
    expect(list[0]?.signedInAt).toBe('2026-03-10T10:00:00.000Z');
  });

  it('§11.4: leaves out sessions that have expired', () => {
    const { devices, userId, clock } = setup();

    clock.advance(31 * DAY);

    expect(devices.list(userId, 's-laptop')).toEqual([]);
  });

  it('§11.4: signs out one device', () => {
    const { devices, userId } = setup();

    expect(devices.signOut(userId, 's-phone').ok).toBe(true);

    expect(devices.list(userId, 's-laptop').map(({ id }) => id)).toEqual(['s-laptop']);
  });

  it('§11.4: reports a device that is already signed out', () => {
    const { devices, userId } = setup();
    devices.signOut(userId, 's-phone');

    expect(devices.signOut(userId, 's-phone')).toEqual({
      ok: false,
      code: 'auth.device-not-found',
    });
  });

  it('§11.4: signs out all devices', () => {
    const { devices, userId } = setup();

    devices.signOutAll(userId);

    expect(devices.list(userId, 's-laptop')).toEqual([]);
  });
});
