import { describe, expect, it } from 'bun:test';
import { openMigratedTestDatabase } from '@taube-bot/audit/server-data/testing';
import {
  AUDIT_ERROR,
  AUDIT_EVENT_TYPE,
  AuditListQuery,
  USER_ACTOR,
  type AuditRecord,
} from '@taube-bot/audit/contracts';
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
import type { AppendableEventInput } from './audit-log';

const DAY_MS = 24 * 60 * 60 * 1000;
const everything = () => AuditListQuery.parse({ limit: 200 });

/** Event types per run, oldest first. */
function runEventsByRun(events: readonly AuditRecord[]) {
  const types = new Map<string, string[]>();
  for (const event of [...events].reverse()) {
    if ('payload' in event && 'runId' in event.payload) {
      const runId = event.payload.runId;
      types.set(runId, [...(types.get(runId) ?? []), event.type]);
    }
  }
  return Object.fromEntries(types);
}

describe('audit log', () => {
  it('§6: every vault run has exactly one started/finished pair or started/interrupted after a crash', () => {
    const { audit } = createTestAudit(openMigratedTestDatabase());
    appendAll(audit, [runStarted('run-1'), runFinished('run-1'), runStarted('run-2')]);

    // Server restart after a crash during run-2.
    audit.markInterruptedRuns();

    expect(runEventsByRun(audit.list(everything()).events)).toEqual({
      'run-1': ['run-started', 'run-finished'],
      'run-2': ['run-started', 'run-interrupted'],
    });
  });

  it('§2.4: marking interrupted runs again at the next start adds nothing', () => {
    const { audit } = createTestAudit(openMigratedTestDatabase());
    appendAll(audit, [runStarted('run-1')]);

    const first = audit.markInterruptedRuns();
    const second = audit.markInterruptedRuns();

    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({
      type: AUDIT_EVENT_TYPE.runInterrupted,
      agentId: RESEARCH,
      vaultEntryId: GITHUB,
      payload: { runId: 'run-1' },
    });
    expect(second).toEqual([]);
  });

  it('§6: retention deletes only events older than one year', () => {
    const { audit, clock } = createTestAudit(openMigratedTestDatabase());
    appendAll(audit, [assigned(RESEARCH)]);
    clock.advance(DAY_MS);
    appendAll(audit, [assigned(MAIL)]);

    clock.advance(365 * DAY_MS);
    const deleted = audit.pruneExpired();

    expect(deleted).toBe(1);
    expect(audit.list(everything()).events.map((event) => event.agentId)).toEqual([MAIL]);
  });

  it('§5.4: a value-set event that carries a secret value is rejected and nothing is stored', () => {
    const { audit } = createTestAudit(openMigratedTestDatabase());
    const withValue = {
      type: AUDIT_EVENT_TYPE.valueSet,
      actor: USER_ACTOR,
      agentId: null,
      vaultEntryId: GITHUB,
      taubeSessionId: null,
      link: null,
      payload: { field: 'pat', replaced: false, value: 'synthetic-canary-value' },
    } as const;

    expect(audit.append(withValue)).toEqual({ ok: false, code: AUDIT_ERROR.invalidEvent });
    expect(audit.list(everything()).events).toEqual([]);
  });

  it('§6: stores the time of the event in UTC', () => {
    const { audit } = createTestAudit(openMigratedTestDatabase());

    const result = audit.append(assigned(RESEARCH));

    expect(result).toMatchObject({ ok: true, value: { at: '2026-03-01T10:00:00.000Z' } });
  });

  it('§6: a command over the size limit is refused whole instead of being cut', () => {
    const { audit } = createTestAudit(openMigratedTestDatabase());
    const started = runStarted('run-1');
    const huge = {
      ...started,
      payload: { ...started.payload, argv: ['gh', 'x'.repeat(5_000_000)] },
    };

    expect(audit.append(huge)).toEqual({ ok: false, code: AUDIT_ERROR.invalidEvent });
    expect(audit.list(everything()).events).toEqual([]);
  });

  it('§5.4: a change of a secret field is refused and its canary value is not stored', () => {
    const { audit, db } = createTestAudit(openMigratedTestDatabase());
    const canary = 'synthetic-canary-7f3a9c';

    const result = audit.appendEntryChange(
      {
        type: AUDIT_EVENT_TYPE.changed,
        actor: USER_ACTOR,
        agentId: null,
        vaultEntryId: GITHUB,
        taubeSessionId: null,
        link: null,
        payload: { changes: [{ field: 'pat', before: null, after: canary }] },
      },
      ['pat'],
    );

    expect(result).toEqual({ ok: false, code: AUDIT_ERROR.secretFieldChange });
    expect(JSON.stringify(db.$client.query('SELECT * FROM audit_events').all())).not.toContain(
      canary,
    );
  });

  it('§6: records a change of an open field with old and new value', () => {
    const { audit } = createTestAudit(openMigratedTestDatabase());

    const result = audit.appendEntryChange(
      {
        type: AUDIT_EVENT_TYPE.changed,
        actor: USER_ACTOR,
        agentId: null,
        vaultEntryId: GITHUB,
        taubeSessionId: null,
        link: null,
        payload: { changes: [{ field: 'username', before: 'old-user', after: 'new-user' }] },
      },
      ['pat'],
    );

    expect(result).toMatchObject({ ok: true, value: { type: 'changed' } });
  });

  it('§5.4: append refuses a "changed" event that a cast slipped past the types', () => {
    const { audit } = createTestAudit(openMigratedTestDatabase());
    const changed = {
      type: AUDIT_EVENT_TYPE.changed,
      actor: USER_ACTOR,
      agentId: null,
      vaultEntryId: GITHUB,
      taubeSessionId: null,
      link: null,
      payload: { changes: [{ field: 'pat', before: null, after: 'synthetic-canary-2b81' }] },
    } as unknown as AppendableEventInput;

    expect(audit.append(changed)).toEqual({ ok: false, code: AUDIT_ERROR.invalidEvent });
    expect(audit.list(everything()).events).toEqual([]);
  });
});
