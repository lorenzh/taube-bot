import { beforeEach, describe, expect, it } from 'bun:test';
import type { AuditEvent } from '@taube-bot/audit/contracts';
import { createTestVault, githubEntry } from '@taube-bot/vault/server-domain/testing';
import { createTestAgentApi, RESEARCH, type TestAgentApi } from './testing';

let t: TestAgentApi<ReturnType<typeof createTestVault>>;

beforeEach(() => {
  t = createTestAgentApi(createTestVault());
});

const queried = (): AuditEvent[] =>
  t.world.audit
    .list({ limit: 200 })
    .events.filter((event): event is AuditEvent => event.type === 'queried');

describe('calls while no turn runs (spec §6)', () => {
  it('§6: the events of such calls name no Taube session, not a placeholder', () => {
    const entry = t.world.vault.user.create(githubEntry());
    if (!entry.ok) throw new Error(entry.code);
    t.world.vault.user.assign(entry.value.id, RESEARCH);
    t.service.vault.list(RESEARCH);

    t.endTurn(t.startTurn(RESEARCH));

    expect(queried()).toMatchObject([{ actor: RESEARCH, taubeSessionId: null, link: null }]);
  });

  it('§6: a call of a running turn still names the turn’s Taube session', () => {
    const entry = t.world.vault.user.create(githubEntry());
    if (!entry.ok) throw new Error(entry.code);
    t.world.vault.user.assign(entry.value.id, RESEARCH);
    const turn = t.startTurn(RESEARCH, 'req-3', 'session-3');
    t.service.vault.list(RESEARCH);

    t.endTurn(turn);

    expect(queried()).toMatchObject([{ taubeSessionId: 'session-3' }]);
  });
});
