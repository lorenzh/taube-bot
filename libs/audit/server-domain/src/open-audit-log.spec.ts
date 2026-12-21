import { describe, expect, it } from 'bun:test';
import { AuditListQuery } from '@taube-bot/audit/contracts';
import { openMigratedTestDatabase } from '@taube-bot/audit/server-data/testing';
import { createManualClock } from '@taube-bot/platform/server-kit';
import { openAuditLog } from './open-audit-log';
import { assigned, RESEARCH, START } from './testing/audit-fixtures';

describe('openAuditLog', () => {
  it('§6: writes inside a caller transaction on the same database, and rolls back with it', () => {
    const db = openMigratedTestDatabase();
    const audit = openAuditLog({ db, clock: createManualClock(START) });
    const events = () => audit.list(AuditListQuery.parse({})).events;

    expect(() =>
      db.transaction(() => {
        audit.append(assigned(RESEARCH));
        throw new Error('the caller change failed');
      }),
    ).toThrow('the caller change failed');
    expect(events()).toEqual([]);

    db.transaction(() => audit.append(assigned(RESEARCH)));
    expect(events()).toMatchObject([
      { type: 'assigned', agentId: RESEARCH, at: START.toISOString() },
    ]);
  });
});
