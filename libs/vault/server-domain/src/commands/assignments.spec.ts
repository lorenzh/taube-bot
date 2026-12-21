import { beforeEach, describe, expect, it } from 'bun:test';
import type { AuditEvent } from '@taube-bot/audit/contracts';
import { AgentId, err, type VaultEntryId } from '@taube-bot/shared/contracts';
import { VAULT_ERROR } from '@taube-bot/vault/contracts';
import { createTestVault, githubEntry, MAIL, RESEARCH, turnOf, type TestVault } from '../testing';

let t: TestVault;
let id: VaultEntryId;

beforeEach(() => {
  t = createTestVault();
  const entry = t.vault.user.create(githubEntry());
  if (!entry.ok) throw new Error(entry.code);
  id = entry.value.id;
});

function events(): AuditEvent[] {
  return t.audit
    .list({ limit: 200 })
    .events.filter((event): event is AuditEvent => event.type !== 'unknown')
    .reverse();
}

describe('assignments', () => {
  it('§5.2: the user assigns an entry to more agents and takes it away again', () => {
    t.vault.user.assign(id, RESEARCH);
    t.vault.user.assign(id, MAIL);

    expect(t.vault.agent.list(turnOf(MAIL))).toMatchObject([{ name: 'github' }]);

    expect(t.vault.user.revoke(id, MAIL)).toMatchObject({ value: { assignedTo: [RESEARCH] } });
    expect(t.vault.agent.list(turnOf(MAIL))).toEqual([]);
    expect(events().slice(1)).toMatchObject([
      { type: 'assigned', actor: 'user', agentId: RESEARCH, vaultEntryId: id },
      { type: 'assigned', actor: 'user', agentId: MAIL, vaultEntryId: id },
      { type: 'revoked', actor: 'user', agentId: MAIL, vaultEntryId: id },
    ]);
  });

  it('§6: assigning twice or revoking an absent assignment records nothing', () => {
    t.vault.user.assign(id, RESEARCH);
    t.vault.user.assign(id, RESEARCH);
    t.vault.user.revoke(id, MAIL);

    expect(events().map(({ type }) => type)).toEqual(['created', 'assigned']);
  });

  it('§5.2: an entry cannot go to an agent that does not exist', () => {
    expect(t.vault.user.assign(id, AgentId.parse('ghost'))).toEqual(err(VAULT_ERROR.agentNotFound));
  });

  it('§9.1: deleting an agent withdraws its entries and orphans the ones it created', () => {
    t.vault.user.assign(id, RESEARCH);
    const { outputMode: _mode, confirmInterpreters: _confirm, ...request } = githubEntry();
    const own = t.vault.agent.create(turnOf(RESEARCH), { ...request, name: 'own', openFields: {} });
    if (!own.ok) throw new Error(own.code);

    t.vault.onAgentDeleted(RESEARCH);
    t.vault.onAgentDeleted(RESEARCH);

    expect(t.vault.user.list()).toMatchObject([
      { name: 'github', assignedTo: [], orphaned: false },
      { name: 'own', assignedTo: [], orphaned: true },
    ]);
    expect(events().filter(({ type }) => type === 'revoked')).toHaveLength(2);
  });
});
