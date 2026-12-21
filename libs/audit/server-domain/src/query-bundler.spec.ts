import { describe, expect, it } from 'bun:test';
import { AuditListQuery } from '@taube-bot/audit/contracts';
import { createTestAudit, GITHUB, RESEARCH, SESSION } from './audit-fixtures';
import { createQueryBundler } from './query-bundler';

const TURN = { agentId: RESEARCH, taubeSessionId: SESSION, turnId: 'turn-7' };
const LINK = { kind: 'turn', turnId: 'turn-7' } as const;

describe('§6: "queried" events bundled per turn', () => {
  it('writes the ta vault list/get calls of one turn as one event at its end', () => {
    const { audit } = createTestAudit();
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
    const { audit } = createTestAudit();

    createQueryBundler(audit).flush(TURN, LINK);

    expect(audit.list(AuditListQuery.parse({})).events).toEqual([]);
  });

  it('starts a new bundle for the next turn', () => {
    const { audit } = createTestAudit();
    const bundler = createQueryBundler(audit);
    const nextTurn = { ...TURN, turnId: 'turn-8' };

    bundler.record(TURN, { command: 'list' });
    bundler.flush(TURN, LINK);
    bundler.record(nextTurn, { command: 'list' });
    bundler.flush(nextTurn, { kind: 'turn', turnId: 'turn-8' });

    expect(audit.list(AuditListQuery.parse({})).events).toHaveLength(2);
  });
});
