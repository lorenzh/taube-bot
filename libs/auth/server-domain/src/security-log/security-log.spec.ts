import { describe, expect, it } from 'bun:test';
import { createSecurityLogRepository } from '@taube-bot/auth/server-data';
import { createManualClock } from '@taube-bot/platform/server-kit';
import { createTestDatabase } from '../testing/test-database';
import { SECURITY_LOG_MAX_ENTRIES } from '../auth.constants';
import { createSecurityLog } from './security-log';

const DAY = 86_400_000;

function setup(maxEntries?: number) {
  const clock = createManualClock(new Date('2026-03-01T10:00:00.000Z'));
  const db = createTestDatabase();
  const log = createSecurityLog({ db, clock, ...(maxEntries === undefined ? {} : { maxEntries }) });
  return { clock, db, log };
}

/** Far above what pruning by an indexed cutoff takes, far below a scan per entry. */
const PRUNE_BUDGET_MS = 1500;
const EVENTS_AT_CAP = 100;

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

  it('§11.4: stays fast at the row cap and keeps exactly the newest entries', () => {
    const { clock, db, log } = setup();
    const repository = createSecurityLogRepository(db);
    const at = clock.now().toISOString();
    for (let seed = 0; seed < SECURITY_LOG_MAX_ENTRIES; seed += 1) {
      repository.append({
        at,
        event: 'login-failed',
        ipAddress: null,
        passkeyName: `seed-${seed}`,
      });
    }

    const started = performance.now();
    for (let event = 0; event < EVENTS_AT_CAP; event += 1) log.record('login-failed');
    const elapsed = performance.now() - started;

    const kept = log.latest(SECURITY_LOG_MAX_ENTRIES + 1);
    expect(kept).toHaveLength(SECURITY_LOG_MAX_ENTRIES);
    expect(kept.at(-1)?.passkeyName).toBe(`seed-${EVENTS_AT_CAP}`);
    expect(elapsed).toBeLessThan(PRUNE_BUDGET_MS);
  });
});
