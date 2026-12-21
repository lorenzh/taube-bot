import { describe, expect, it } from 'bun:test';
import { createManualClock } from '@taube-bot/platform/server-kit';
import { createDevices } from '../devices/devices';
import { createSecurityLog } from '../security-log/security-log';
import { createTestDatabase } from '../testing/test-database';
import { insertPasskey, insertSession, insertUser } from '../testing/test-rows';
import { createPasskeys } from './passkeys';

const NOW = new Date('2026-03-10T10:00:00.000Z');

function setup() {
  const db = createTestDatabase();
  const clock = createManualClock(NOW);
  const securityLog = createSecurityLog({ db, clock });
  const userId = insertUser(db);
  insertPasskey(db, { id: 'pk-phone', userId, credentialId: 'cred-phone', name: 'Pixel 7' });
  insertPasskey(db, { id: 'pk-laptop', userId, credentialId: 'cred-laptop', name: 'Laptop' });
  insertSession(db, { id: 's-phone', userId, credentialId: 'cred-phone', createdAt: NOW });
  insertSession(db, { id: 's-laptop', userId, credentialId: 'cred-laptop', createdAt: NOW });
  return {
    userId,
    securityLog,
    devices: createDevices({ db, clock }),
    passkeys: createPasskeys({ db, securityLog }),
  };
}

describe('createPasskeys', () => {
  it('§11.4: removing a passkey ends its sessions', () => {
    const { passkeys, devices, userId } = setup();

    const result = passkeys.remove({ userId, passkeyId: 'pk-phone', ipAddress: '203.0.113.7' });

    expect(result.ok).toBe(true);
    expect(devices.list(userId, 's-laptop').map(({ id }) => id)).toEqual(['s-laptop']);
    expect(passkeys.count()).toBe(1);
  });

  it('§11.4: the security log records a removed passkey', () => {
    const { passkeys, securityLog, userId } = setup();

    passkeys.remove({ userId, passkeyId: 'pk-phone', ipAddress: '203.0.113.7' });

    expect(securityLog.latest(1)).toEqual([
      {
        id: 1,
        at: '2026-03-10T10:00:00.000Z',
        event: 'passkey-removed',
        ipAddress: '203.0.113.7',
        passkeyName: 'Pixel 7',
      },
    ]);
  });

  it('§11.4: the last passkey cannot be removed', () => {
    const { passkeys, userId } = setup();
    passkeys.remove({ userId, passkeyId: 'pk-phone', ipAddress: null });

    const result = passkeys.remove({ userId, passkeyId: 'pk-laptop', ipAddress: null });

    expect(result).toEqual({ ok: false, code: 'auth.last-passkey' });
    expect(passkeys.count()).toBe(1);
  });

  it('§11.4: reports a passkey that does not exist', () => {
    const { passkeys, userId } = setup();

    const result = passkeys.remove({ userId, passkeyId: 'pk-unknown', ipAddress: null });

    expect(result).toEqual({ ok: false, code: 'auth.passkey-not-found' });
  });
});
