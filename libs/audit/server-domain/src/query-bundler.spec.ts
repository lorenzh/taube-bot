import { describe, expect, it } from 'bun:test';
import { openMigratedTestDatabase } from '@taube-bot/audit/server-data/testing';
import { AUDIT_LIMITS, AuditListQuery } from '@taube-bot/audit/contracts';
import { createTestBundler, GITHUB, RESEARCH, SESSION } from './testing/audit-fixtures';

const TURN = { agentId: RESEARCH, taubeSessionId: SESSION, turnId: 'turn-7' };
const LINK = { kind: 'turn', turnId: 'turn-7' } as const;
const NOT_ASSIGNED = {
  command: 'get',
  name: 'github',
  entryId: GITHUB,
  reason: 'vault.not-found',
} as const;

function setup() {
  const test = createTestBundler(openMigratedTestDatabase());
  const events = () => test.audit.list(AuditListQuery.parse({})).events;
  return { ...test, events };
}

describe('§6: "queried" events bundled per turn', () => {
  it('writes the ta vault list/get calls of one turn as one event at its end', () => {
    const { bundler, events } = setup();

    bundler.record(TURN, { command: 'list' });
    bundler.record(TURN, { command: 'get', entryId: GITHUB });
    expect(bundler.flush(TURN, LINK)).toEqual({ ok: true, value: undefined });

    expect(events()).toEqual([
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
    const { bundler, events } = setup();

    bundler.flush(TURN, LINK);

    expect(events()).toEqual([]);
  });

  it('starts a new bundle for the next turn', () => {
    const { bundler, events } = setup();
    const nextTurn = { ...TURN, turnId: 'turn-8' };

    bundler.record(TURN, { command: 'list' });
    bundler.flush(TURN, LINK);
    bundler.record(nextTurn, { command: 'list' });
    bundler.flush(nextTurn, { kind: 'turn', turnId: 'turn-8' });

    expect(events()).toHaveLength(2);
  });

  it('lists 256 calls of a turn and counts the rest as overflow', () => {
    const { bundler, events } = setup();

    for (let call = 0; call < AUDIT_LIMITS.listItems + 744; call++)
      bundler.record(TURN, { command: 'list' });
    bundler.flush(TURN, LINK);

    expect(events()).toHaveLength(1);
    expect(events()[0]).toMatchObject({ type: 'queried', payload: { overflow: 744 } });
    const [event] = events();
    expect(event?.type === 'queried' && event.payload.queries).toHaveLength(AUDIT_LIMITS.listItems);
  });
});

describe('§6: "refused" events bundled per turn', () => {
  it('collapses identical refusals of a turn into one item with a count', () => {
    const { bundler, events } = setup();

    for (let call = 0; call < 1000; call++) bundler.refuse(TURN, NOT_ASSIGNED);
    bundler.refuse(TURN, { ...NOT_ASSIGNED, command: 'update', reason: 'vault.rules-locked' });
    bundler.flush(TURN, LINK);

    expect(events()).toEqual([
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
    const { bundler, events } = setup();
    const nextTurn = { ...TURN, turnId: 'turn-8' };

    bundler.record(TURN, { command: 'list' });
    bundler.refuse(TURN, NOT_ASSIGNED);
    bundler.refuse(nextTurn, NOT_ASSIGNED);
    bundler.flush(TURN, LINK);

    expect(
      events()
        .map((event) => event.type)
        .sort(),
    ).toEqual(['queried', 'refused']);
  });

  it('lists 256 distinct refusals and counts the refused calls past them as overflow', () => {
    const { bundler, events } = setup();

    for (let call = 0; call < AUDIT_LIMITS.listItems + 100; call++)
      bundler.refuse(TURN, { ...NOT_ASSIGNED, name: `entry-${call}` });
    bundler.refuse(TURN, { ...NOT_ASSIGNED, name: 'entry-0' });
    bundler.refuse(TURN, { ...NOT_ASSIGNED, name: 'entry-past-the-cap' });
    bundler.flush(TURN, LINK);

    const [event] = events();
    expect(events()).toHaveLength(1);
    expect(event).toMatchObject({ type: 'refused', payload: { overflow: 101 } });
    const refusals = event?.type === 'refused' ? event.payload.refusals : [];
    expect(refusals).toHaveLength(AUDIT_LIMITS.listItems);
    expect(refusals[0]).toMatchObject({ name: 'entry-0', count: 2 });
  });
});
