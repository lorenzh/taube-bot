import { describe, expect, it } from 'bun:test';
import { openMigratedTestDatabase } from '@taube-bot/audit/server-data/testing';
import { AUDIT_ERROR, AUDIT_LIMITS, AuditListQuery } from '@taube-bot/audit/contracts';
import { QUERY_BUNDLER_LIMITS } from './query-bundler';
import { createTestBundler, GITHUB, MAIL, RESEARCH, SESSION } from './testing/audit-fixtures';

const turnOf = (agentId = RESEARCH, turnId = 'turn-1') => ({
  agentId,
  taubeSessionId: SESSION,
  turnId,
});

function setup() {
  const test = createTestBundler(openMigratedTestDatabase());
  const events = () => test.audit.list(AuditListQuery.parse({ limit: 200 })).events.reverse();
  return { ...test, events };
}

describe('open turns are bounded', () => {
  it('flushes the least recently used turn when a 65th turn opens', () => {
    const { bundler, events } = setup();

    for (let turn = 0; turn < QUERY_BUNDLER_LIMITS.openTurns; turn++)
      bundler.record(turnOf(RESEARCH, `turn-${turn}`), { command: 'list' });
    bundler.record(turnOf(RESEARCH, 'turn-0'), { command: 'list' });
    expect(events()).toEqual([]);
    bundler.record(turnOf(RESEARCH, 'turn-new'), { command: 'list' });

    expect(events()).toEqual([
      expect.objectContaining({
        type: 'queried',
        link: null,
        payload: { turnId: 'turn-1', queries: [{ command: 'list' }] },
      }),
    ]);
  });

  it('flushes a turn idle for 2 hours at the next call, without losing its calls', () => {
    const { bundler, clock, events } = setup();
    bundler.record(turnOf(RESEARCH, 'turn-old'), { command: 'list' });

    clock.advance(QUERY_BUNDLER_LIMITS.idleMs - 1);
    bundler.record(turnOf(MAIL), { command: 'list' });
    expect(events()).toEqual([]);
    clock.advance(1);
    bundler.record(turnOf(MAIL), { command: 'list' });

    expect(events()).toEqual([
      expect.objectContaining({
        type: 'queried',
        agentId: RESEARCH,
        payload: { turnId: 'turn-old', queries: [{ command: 'list' }] },
      }),
    ]);
  });

  it('§9.1: flushAgent writes every open turn of a deleted agent and keeps the others', () => {
    const { bundler, events } = setup();
    bundler.record(turnOf(RESEARCH, 'turn-1'), { command: 'list' });
    bundler.refuse(turnOf(RESEARCH, 'turn-2'), {
      command: 'get',
      name: 'github',
      entryId: GITHUB,
      reason: 'vault.not-found',
    });
    bundler.record(turnOf(MAIL), { command: 'list' });

    expect(bundler.flushAgent(RESEARCH)).toEqual({ ok: true, value: undefined });

    expect(events().map(({ type, agentId }) => [type, agentId])).toEqual([
      ['queried', RESEARCH],
      ['refused', RESEARCH],
    ]);
  });
});

describe('a bundle the audit refuses', () => {
  it('is logged without its values and returned', () => {
    const { bundler, events, logged } = setup();
    const tooLong = 'secret-looking-name-'.repeat(AUDIT_LIMITS.name);

    bundler.refuse(turnOf(), {
      command: 'get',
      name: tooLong,
      entryId: null,
      reason: 'vault.not-found',
    });
    const result = bundler.flush(turnOf(), null);

    expect(result).toEqual({ ok: false, code: AUDIT_ERROR.invalidEvent });
    expect(events()).toEqual([]);
    expect(logged).toHaveLength(1);
    expect(logged[0]).toContain('audit bundle not written');
    expect(logged[0]).toContain(AUDIT_ERROR.invalidEvent);
    expect(logged[0]).not.toContain('secret-looking-name');
  });
});
