import { describe, expect, it } from 'bun:test';
import {
  AUDIT_ERROR,
  AUDIT_EVENT_TYPE,
  AuditListQuery,
  USER_ACTOR,
  type AuditEvent,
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
} from './audit-fixtures';

const DAY_MS = 24 * 60 * 60 * 1000;
const everything = () => AuditListQuery.parse({ limit: 200 });

/** Event types per run, oldest first. */
function runEventsByRun(events: readonly AuditEvent[]) {
  const types = new Map<string, string[]>();
  for (const event of [...events].reverse()) {
    if ('runId' in event.payload) {
      const runId = event.payload.runId;
      types.set(runId, [...(types.get(runId) ?? []), event.type]);
    }
  }
  return Object.fromEntries(types);
}

describe('audit log', () => {
  it('§6: every vault run has exactly one started/finished pair or started/interrupted after a crash', () => {
    const { audit } = createTestAudit();
    appendAll(audit, [runStarted('run-1'), runFinished('run-1'), runStarted('run-2')]);

    // Server restart after a crash during run-2.
    audit.markInterruptedRuns();

    expect(runEventsByRun(audit.list(everything()).events)).toEqual({
      'run-1': ['run-started', 'run-finished'],
      'run-2': ['run-started', 'run-interrupted'],
    });
  });

  it('§2.4: marking interrupted runs again at the next start adds nothing', () => {
    const { audit } = createTestAudit();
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
    const { audit, clock } = createTestAudit();
    appendAll(audit, [assigned(RESEARCH)]);
    clock.advance(DAY_MS);
    appendAll(audit, [assigned(MAIL)]);

    clock.advance(365 * DAY_MS);
    const deleted = audit.pruneExpired();

    expect(deleted).toBe(1);
    expect(audit.list(everything()).events.map((event) => event.agentId)).toEqual([MAIL]);
  });

  it('§5.4: a value-set event that carries a secret value is rejected and nothing is stored', () => {
    const { audit } = createTestAudit();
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
    const { audit } = createTestAudit();

    const result = audit.append(assigned(RESEARCH));

    expect(result).toMatchObject({ ok: true, value: { at: '2026-03-01T10:00:00.000Z' } });
  });
});
