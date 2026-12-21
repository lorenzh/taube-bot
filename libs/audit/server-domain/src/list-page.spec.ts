import { describe, expect, it } from 'bun:test';
import { openMigratedTestDatabase } from '@taube-bot/audit/server-data/testing';
import { AUDIT_EVENT_TYPE, AuditListQuery } from '@taube-bot/audit/contracts';
import { VaultEntryId } from '@taube-bot/shared/contracts';
import {
  appendAll,
  assigned,
  createTestAudit,
  GITHUB,
  MAIL,
  RESEARCH,
  runFinished,
  runStarted,
} from './testing/audit-fixtures';

const HOUR_MS = 60 * 60 * 1000;
const MAILBOX = VaultEntryId.parse('entry-mailbox');

/** research runs at 10:00, mail is assigned the mailbox at 11:00, research finishes at 12:00. */
function auditWithThreeHours() {
  const test = createTestAudit(openMigratedTestDatabase());
  appendAll(test.audit, [runStarted('run-1')]);
  test.clock.advance(HOUR_MS);
  appendAll(test.audit, [assigned(MAIL, MAILBOX)]);
  test.clock.advance(HOUR_MS);
  appendAll(test.audit, [runFinished('run-1')]);
  return test.audit;
}

const typesOf = (query: Record<string, unknown>) =>
  auditWithThreeHours()
    .list(AuditListQuery.parse(query))
    .events.map((event) => event.type);

describe('§6: audit list filters', () => {
  it('lists newest first without a filter', () => {
    expect(typesOf({})).toEqual(['run-finished', 'assigned', 'run-started']);
  });

  it('filters by agent', () => {
    expect(typesOf({ agentId: MAIL })).toEqual(['assigned']);
    expect(typesOf({ agentId: RESEARCH })).toEqual(['run-finished', 'run-started']);
  });

  it('filters by event type', () => {
    expect(typesOf({ type: AUDIT_EVENT_TYPE.runStarted })).toEqual(['run-started']);
  });

  it('filters by vault entry', () => {
    expect(typesOf({ vaultEntryId: GITHUB })).toEqual(['run-finished', 'run-started']);
  });

  it('filters by time range, from inclusive and to exclusive', () => {
    const query = { from: '2026-03-01T11:00:00.000Z', to: '2026-03-01T12:00:00.000Z' };
    expect(typesOf(query)).toEqual(['assigned']);
  });
});

describe('§6: audit list pages', () => {
  it('walks all events page by page, newest first, without gaps or repeats', () => {
    const audit = auditWithThreeHours();

    const first = audit.list(AuditListQuery.parse({ limit: 2 }));
    const cursor = first.nextCursor ?? undefined;
    const second = audit.list(AuditListQuery.parse({ limit: 2, cursor }));

    expect(first.events.map((event) => event.type)).toEqual(['run-finished', 'assigned']);
    expect(second.events.map((event) => event.type)).toEqual(['run-started']);
    expect(second.nextCursor).toBeNull();
  });

  it('lists an event stored in an older shape as unknown instead of failing', () => {
    const { audit, db } = createTestAudit(openMigratedTestDatabase());
    appendAll(audit, [assigned(MAIL)]);
    db.$client.run(
      `INSERT INTO audit_events (at, type, actor, agent_id, payload)
       VALUES (?, 'value-set', 'user', NULL, '{"field":"pat","replacedAt":1}')`,
      [Date.parse('2026-03-01T11:00:00.000Z')],
    );

    const { events } = audit.list(AuditListQuery.parse({}));

    expect(events.map((event) => event.type)).toEqual(['unknown', 'assigned']);
    expect(events[0]).toMatchObject({ storedType: 'value-set', at: '2026-03-01T11:00:00.000Z' });
  });
});
