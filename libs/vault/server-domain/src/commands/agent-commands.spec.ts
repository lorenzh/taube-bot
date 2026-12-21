import { beforeEach, describe, expect, it } from 'bun:test';
import type { AuditEvent } from '@taube-bot/audit/contracts';
import { err } from '@taube-bot/shared/contracts';
import {
  VAULT_ERROR,
  VAULT_LIMITS,
  type AgentCreateEntryInput,
  type AgentVaultEntry,
} from '@taube-bot/vault/contracts';
import {
  CANARY,
  createTestVault,
  githubEntry,
  MAIL,
  RESEARCH,
  turnOf,
  type TestVault,
} from '../testing';

const HOUR_MS = 60 * 60 * 1000;
const research = turnOf(RESEARCH);
const mail = turnOf(MAIL);

let t: TestVault;

beforeEach(() => {
  t = createTestVault();
});

function request(overrides: Partial<AgentCreateEntryInput> = {}): AgentCreateEntryInput {
  return {
    name: 'github',
    description: 'Pull requests of the synthetic repo',
    type: 'cli-token',
    host: 'github.com',
    programs: ['gh'],
    openFields: {},
    secretFields: ['pat'],
    ...overrides,
  };
}

function requested(overrides: Partial<AgentCreateEntryInput> = {}): AgentVaultEntry {
  const entry = t.vault.agent.create(research, request(overrides));
  if (!entry.ok) throw new Error(entry.code);
  return entry.value;
}

function events(): AuditEvent[] {
  return t.audit
    .list({ limit: 200 })
    .events.filter((event): event is AuditEvent => event.type !== 'unknown')
    .reverse();
}

describe('agent commands', () => {
  it('§5.1 rule 2: an entry an agent creates is requested and assigned to it', () => {
    const entry = requested();

    expect(entry).toMatchObject({ name: 'github', state: 'requested', outputMode: 'masked' });
    expect(t.vault.user.get(entry.id)).toMatchObject({
      value: { createdBy: RESEARCH, assignedTo: [RESEARCH] },
    });
    expect(events()).toMatchObject([
      {
        type: 'created',
        actor: RESEARCH,
        agentId: RESEARCH,
        taubeSessionId: research.taubeSessionId,
      },
      { type: 'assigned', actor: RESEARCH, agentId: RESEARCH, vaultEntryId: entry.id },
    ]);
  });

  it('§5.1 rule 1: another agent neither sees nor changes the entry', () => {
    requested();

    expect(t.vault.agent.list(mail)).toEqual([]);
    expect(t.vault.agent.get(mail, 'github')).toEqual(err(VAULT_ERROR.notFound));
    expect(t.vault.agent.update(mail, 'github', { description: 'mine' })).toEqual(
      err(VAULT_ERROR.notFound),
    );
  });

  it('§5.2: before a value is set, the agent changes host, type and programs', () => {
    requested();

    const updated = t.vault.agent.update(research, 'github', { host: 'api.github.com' });

    expect(updated).toMatchObject({ value: { host: 'api.github.com' } });
    expect(events().at(-1)).toMatchObject({ type: 'rules-changed', actor: RESEARCH });
  });

  it('§5: an agent cannot change the host of an entry whose value is set', () => {
    const entry = requested();
    t.vault.user.setValues(entry.id, { values: { pat: CANARY } });

    expect(t.vault.agent.update(research, 'github', { host: 'attacker.example' })).toEqual(
      err(VAULT_ERROR.rulesLocked),
    );
    expect(t.vault.agent.update(research, 'github', { openFields: { user: 'x' } })).toEqual(
      err(VAULT_ERROR.rulesLocked),
    );
    expect(t.vault.agent.update(research, 'github', { description: 'CI' })).toMatchObject({
      value: { description: 'CI', host: 'github.com' },
    });
  });

  it.each(['bash', 'python3'])('§5.2: an agent cannot put %s on the program list', (shell) => {
    expect(t.vault.agent.create(research, request({ programs: ['gh', shell] }))).toEqual(
      err(VAULT_ERROR.interpreterNotAllowed),
    );
    requested();
    expect(t.vault.agent.update(research, 'github', { programs: ['gh', shell] })).toEqual(
      err(VAULT_ERROR.interpreterNotAllowed),
    );
  });

  it('§5.2: a shell the user added stays when the agent changes the programs', () => {
    const entry = requested();
    t.vault.user.update(entry.id, { programs: ['gh', 'bash'], confirmInterpreters: true });

    const updated = t.vault.agent.update(research, 'github', { programs: ['gh', 'git', 'bash'] });

    expect(updated).toMatchObject({ value: { programs: ['gh', 'git', 'bash'] } });
  });

  it('§5: after the user rejects the request, ta vault get reports rejected', () => {
    const entry = requested();
    t.vault.user.reject(entry.id);

    expect(t.vault.agent.get(research, 'github')).toMatchObject({ value: { state: 'rejected' } });
  });

  it('§5.2: an agent sees whether a value is set, never the value', () => {
    const entry = requested();
    t.vault.user.setValues(entry.id, { values: { pat: CANARY } });

    const seen = [t.vault.agent.list(research), t.vault.agent.get(research, 'github')];

    expect(seen[0]).toMatchObject([{ state: 'set', secretFields: [{ name: 'pat', isSet: true }] }]);
    expect(JSON.stringify(seen)).not.toContain(CANARY);
  });

  it('§6: list and get calls of one turn become one queried event', () => {
    const entry = requested();
    t.vault.agent.list(research);
    t.vault.agent.get(research, 'github');
    t.vault.agent.get(research, 'unknown');

    t.queries.flush(research, null);

    expect(events().at(-1)).toMatchObject({
      type: 'queried',
      actor: RESEARCH,
      payload: {
        turnId: 'turn-1',
        queries: [{ command: 'list' }, { command: 'get', entryId: entry.id }],
      },
    });
  });

  it('§5.2: an agent creates at most 10 entries within 24 hours', () => {
    for (let index = 0; index < VAULT_LIMITS.newEntriesPerAgentPerDay; index += 1) {
      requested({ name: `entry-${index}` });
    }

    expect(t.vault.agent.create(research, request({ name: 'one-more' }))).toEqual(
      err(VAULT_ERROR.dailyLimit),
    );
    t.clock.advance(24 * HOUR_MS);
    expect(t.vault.agent.create(research, request({ name: 'one-more' }))).toMatchObject({
      ok: true,
    });
  });

  it('§5.2: an agent has at most 50 entries, whoever assigns them', () => {
    for (let index = 0; index < VAULT_LIMITS.entriesPerAgent; index += 1) {
      const entry = t.vault.user.create(githubEntry({ name: `entry-${index}` }));
      if (entry.ok) t.vault.user.assign(entry.value.id, RESEARCH);
    }
    const extra = t.vault.user.create(githubEntry({ name: 'extra' }));
    if (!extra.ok) throw new Error(extra.code);

    expect(t.vault.agent.create(research, request())).toEqual(err(VAULT_ERROR.entryLimit));
    expect(t.vault.user.assign(extra.value.id, RESEARCH)).toEqual(err(VAULT_ERROR.entryLimit));
  });

  it('§5.2: a taken name is refused and leaves no audit event', () => {
    t.vault.user.create(githubEntry());

    expect(t.vault.agent.create(research, request())).toEqual(err(VAULT_ERROR.nameTaken));
    expect(events().map(({ type }) => type)).toEqual(['created']);
  });
});
