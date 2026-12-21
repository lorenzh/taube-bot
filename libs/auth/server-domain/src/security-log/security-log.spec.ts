import { describe, expect, it } from 'bun:test';
import { createManualClock } from '@taube-bot/platform/server-kit';
import { createTestDatabase } from '../testing/test-database';
import { createSecurityLog } from './security-log';

const DAY = 86_400_000;

function setup(maxEntries?: number) {
  const clock = createManualClock(new Date('2026-03-01T10:00:00.000Z'));
  const db = createTestDatabase();
  const log = createSecurityLog({ db, clock, ...(maxEntries === undefined ? {} : { maxEntries }) });
  return { clock, log };
}

describe('createSecurityLog', () => {
  it('§11.4: keeps entries for 90 days', () => {
    const { clock, log } = setup();
    log.record('login-failed', { ipAddress: '192.0.2.50' });
    clock.advance(90 * DAY);
    log.record('login-failed', { ipAddress: '192.0.2.51' });

    clock.advance(1);
    log.record('login-failed', { ipAddress: '192.0.2.52' });

    expect(log.latest(10).map(({ ipAddress }) => ipAddress)).toEqual(['192.0.2.52', '192.0.2.51']);
  });

  it('§11.4: drops the oldest entries above the row cap', () => {
    const { clock, log } = setup(3);
    for (const ipAddress of ['192.0.2.1', '192.0.2.2', '192.0.2.3', '192.0.2.4']) {
      log.record('login-failed', { ipAddress });
      clock.advance(1000);
    }

    expect(log.latest(10).map(({ ipAddress }) => ipAddress)).toEqual([
      '192.0.2.4',
      '192.0.2.3',
      '192.0.2.2',
    ]);
  });
});
