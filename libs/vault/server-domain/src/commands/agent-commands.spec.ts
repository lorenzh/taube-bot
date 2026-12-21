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
  setValuesAsApp,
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
    setValuesAsApp(t.vault, entry.id, { pat: CANARY });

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
    setValuesAsApp(t.vault, entry.id, { pat: CANARY });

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

  it('§5.2: names are unique across all agents; a taken name is refused and audited', () => {
    const taken = t.vault.user.create(githubEntry());
    if (!taken.ok) throw new Error(taken.code);

    expect(t.vault.agent.create(research, request())).toEqual(err(VAULT_ERROR.nameTaken));
    t.queries.flush(research, null);
    expect(events().at(-1)).toMatchObject({
      type: 'refused',
      actor: RESEARCH,
      payload: {
        refusals: [
          {
            command: 'create',
            name: 'github',
            entryId: taken.value.id,
            reason: 'vault.name-taken',
          },
        ],
      },
    });
  });

  it('§5.2: once one of two values is sealed, the agent cannot change the rules', () => {
    const entry = requested({ secretFields: ['pat', 'otp'] });
    setValuesAsApp(t.vault, entry.id, { pat: CANARY });

    expect(t.vault.agent.update(research, 'github', { host: 'evil.example' })).toEqual(
      err(VAULT_ERROR.rulesLocked),
    );
    expect(t.vault.user.get(entry.id)).toMatchObject({ value: { state: 'requested' } });
  });

  it('§6: refused agent requests leave a refused event with the reason', () => {
    const entry = requested();
    setValuesAsApp(t.vault, entry.id, { pat: CANARY });

    t.vault.agent.get(mail, 'github');
    t.vault.agent.update(research, 'github', { programs: ['curl'] });
    t.vault.agent.create(research, request({ name: 'shell', programs: ['bash'] }));
    t.vault.agent.get(mail, 'no-such-entry');
    t.queries.flush(mail, null);
    t.queries.flush(research, null);

    expect(events().filter(({ type }) => type === 'refused')).toMatchObject([
      {
        actor: MAIL,
        payload: {
          turnId: 'turn-1',
          refusals: [{ command: 'get', entryId: entry.id, reason: 'vault.not-found', count: 1 }],
        },
      },
      {
        actor: RESEARCH,
        payload: {
          refusals: [
            { command: 'update', entryId: entry.id, reason: 'vault.rules-locked' },
            {
              command: 'create',
              name: 'shell',
              entryId: null,
              reason: 'vault.interpreter-not-allowed',
            },
          ],
        },
      },
    ]);
  });

  it('§6: 1000 identical refused calls of one turn leave one event with a count', () => {
    const entry = requested();
    const before = events().length;

    for (let call = 0; call < 1000; call++) t.vault.agent.get(mail, 'github');
    expect(events()).toHaveLength(before);
    t.queries.flush(mail, null);

    expect(events().slice(before)).toMatchObject([
      {
        type: 'refused',
        actor: MAIL,
        payload: {
          refusals: [
            {
              command: 'get',
              name: 'github',
              entryId: entry.id,
              reason: 'vault.not-found',
              count: 1000,
            },
          ],
        },
      },
    ]);
  });

  it('§9.1: deleting an agent writes its open turn before its assignments are withdrawn', () => {
    requested();
    t.vault.agent.list(research);
    t.vault.agent.get(research, 'unknown');
    t.vault.agent.list(mail);

    t.vault.onAgentDeleted(RESEARCH);

    const types = events().map(({ type, agentId }) => `${type}:${agentId ?? ''}`);
    expect(types.slice(-2)).toEqual(['queried:research', 'revoked:research']);
    expect(types).not.toContain('queried:mail');
  });

  it('§9.1: an agent deleted while its call comes in gets no entry and no assignment', () => {
    requested();
    t.vault.onAgentDeleted(RESEARCH);
    t.agents.delete(RESEARCH);

    expect(t.vault.agent.create(research, request({ name: 'late' }))).toEqual(
      err(VAULT_ERROR.agentNotFound),
    );
    expect(t.vault.agent.get(research, 'github')).toEqual(err(VAULT_ERROR.agentNotFound));
    expect(t.vault.agent.list(research)).toEqual([]);
    expect(t.vault.user.list().flatMap(({ assignedTo }) => assignedTo)).toEqual([]);
  });
});
