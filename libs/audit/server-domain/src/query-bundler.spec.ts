import { describe, expect, it } from 'bun:test';
import { openMigratedTestDatabase } from '@taube-bot/audit/server-data/testing';
import { AUDIT_LIMITS, AuditListQuery } from '@taube-bot/audit/contracts';
import { createTestAudit, GITHUB, RESEARCH, SESSION } from './testing/audit-fixtures';
import { createQueryBundler } from './query-bundler';

const TURN = { agentId: RESEARCH, taubeSessionId: SESSION, turnId: 'turn-7' };
const LINK = { kind: 'turn', turnId: 'turn-7' } as const;

describe('§6: "queried" events bundled per turn', () => {
  it('writes the ta vault list/get calls of one turn as one event at its end', () => {
    const { audit } = createTestAudit(openMigratedTestDatabase());
    const bundler = createQueryBundler(audit);

    bundler.record(TURN, { command: 'list' });
    bundler.record(TURN, { command: 'get', entryId: GITHUB });
    bundler.flush(TURN, LINK);

    expect(audit.list(AuditListQuery.parse({})).events).toEqual([
      expect.objectContaining({
        type: 'queried',
        actor: RESEARCH,
        taubeSessionId: SESSION,
        link: LINK,
        payload: {
          turnId: 'turn-7',
          queries: [{ command: 'list' }, { command: 'get', entryId: GITHUB }],
        },
      }),
    ]);
  });

  it('writes nothing for a turn without vault queries', () => {
    const { audit } = createTestAudit(openMigratedTestDatabase());

    createQueryBundler(audit).flush(TURN, LINK);

    expect(audit.list(AuditListQuery.parse({})).events).toEqual([]);
  });

  it('starts a new bundle for the next turn', () => {
    const { audit } = createTestAudit(openMigratedTestDatabase());
    const bundler = createQueryBundler(audit);
    const nextTurn = { ...TURN, turnId: 'turn-8' };

    bundler.record(TURN, { command: 'list' });
    bundler.flush(TURN, LINK);
    bundler.record(nextTurn, { command: 'list' });
    bundler.flush(nextTurn, { kind: 'turn', turnId: 'turn-8' });

    expect(audit.list(AuditListQuery.parse({})).events).toHaveLength(2);
  });

  it('splits a turn with more calls than one event holds into several events, none cut', () => {
    const { audit } = createTestAudit(openMigratedTestDatabase());
    const bundler = createQueryBundler(audit);

    for (let call = 0; call < AUDIT_LIMITS.listItems + 1; call++)
      bundler.record(TURN, { command: 'list' });
    bundler.flush(TURN, LINK);

    const events = audit.list(AuditListQuery.parse({})).events;
    expect(
      events.map((event) => (event.type === 'queried' ? event.payload.queries.length : 0)),
    ).toEqual([1, AUDIT_LIMITS.listItems]);
  });
});

describe('§6: "refused" events bundled per turn', () => {
  const NOT_ASSIGNED = {
    command: 'get',
    name: 'github',
    entryId: GITHUB,
    reason: 'vault.not-found',
  } as const;

  it('collapses identical refusals of a turn into one item with a count', () => {
    const { audit } = createTestAudit(openMigratedTestDatabase());
    const bundler = createQueryBundler(audit);

    for (let call = 0; call < 1000; call++) bundler.refuse(TURN, NOT_ASSIGNED);
    bundler.refuse(TURN, { ...NOT_ASSIGNED, command: 'update', reason: 'vault.rules-locked' });
    bundler.flush(TURN, LINK);

    expect(audit.list(AuditListQuery.parse({})).events).toEqual([
      expect.objectContaining({
        type: 'refused',
        actor: RESEARCH,
        agentId: RESEARCH,
        vaultEntryId: null,
        link: LINK,
        payload: {
          turnId: 'turn-7',
          refusals: [
            { ...NOT_ASSIGNED, count: 1000 },
            { ...NOT_ASSIGNED, command: 'update', reason: 'vault.rules-locked', count: 1 },
          ],
        },
      }),
    ]);
  });

  it('keeps refusals of another turn and the queries of the turn apart', () => {
    const { audit } = createTestAudit(openMigratedTestDatabase());
    const bundler = createQueryBundler(audit);
    const nextTurn = { ...TURN, turnId: 'turn-8' };

    bundler.record(TURN, { command: 'list' });
    bundler.refuse(TURN, NOT_ASSIGNED);
    bundler.refuse(nextTurn, NOT_ASSIGNED);
    bundler.flush(TURN, LINK);

    const events = audit.list(AuditListQuery.parse({})).events;
    expect(events.map((event) => event.type).sort()).toEqual(['queried', 'refused']);
  });

  it('splits more distinct refusals than one event holds into several events', () => {
    const { audit } = createTestAudit(openMigratedTestDatabase());
    const bundler = createQueryBundler(audit);

    for (let call = 0; call < AUDIT_LIMITS.listItems + 1; call++)
      bundler.refuse(TURN, { ...NOT_ASSIGNED, name: `entry-${call}` });
    bundler.flush(TURN, LINK);

    const events = audit.list(AuditListQuery.parse({})).events;
    expect(
      events.map((event) => (event.type === 'refused' ? event.payload.refusals.length : 0)),
    ).toEqual([1, AUDIT_LIMITS.listItems]);
  });
});
