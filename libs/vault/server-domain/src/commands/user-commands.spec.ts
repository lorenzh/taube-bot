import { beforeEach, describe, expect, it } from 'bun:test';
import type { AuditEvent } from '@taube-bot/audit/contracts';
import { err, type VaultEntryId } from '@taube-bot/shared/contracts';
import { VAULT_ERROR, type VaultEntry } from '@taube-bot/vault/contracts';
import {
  CANARY,
  createTestVault,
  databaseContains,
  githubEntry,
  RESEARCH,
  setValuesAsApp,
  turnOf,
  type TestVault,
} from '../testing';

let t: TestVault;

beforeEach(() => {
  t = createTestVault();
});

function created(overrides: Parameters<typeof githubEntry>[0] = {}): VaultEntry {
  const entry = t.vault.user.create(githubEntry(overrides));
  if (!entry.ok) throw new Error(entry.code);
  return entry.value;
}

function events(): AuditEvent[] {
  return t.audit
    .list({ limit: 200 })
    .events.filter((event): event is AuditEvent => event.type !== 'unknown')
    .reverse();
}

const types = () => events().map(({ type }) => type);

function setPat(id: VaultEntryId, value = CANARY) {
  return setValuesAsApp(t.vault, id, { pat: value });
}

describe('user commands', () => {
  it('§5.2: an entry the user creates is requested, assigned to nobody, and audited', () => {
    const entry = created();

    expect(entry).toMatchObject({ state: 'requested', createdBy: 'user', assignedTo: [] });
    expect(entry.secretFields).toEqual([
      { name: 'pat', isSet: false, setAt: null, keyLost: false },
    ]);
    expect(events()).toMatchObject([
      {
        type: 'created',
        actor: 'user',
        vaultEntryId: entry.id,
        payload: { name: 'github', openFields: { user: 'synthetic-user' }, secretFields: ['pat'] },
      },
    ]);
  });

  it('§5.2: setting every secret value makes the entry set', () => {
    const entry = created({ secretFields: ['pat', 'otp'] });

    expect(setValuesAsApp(t.vault, entry.id, { pat: CANARY })).toMatchObject({
      value: { state: 'requested' },
    });
    expect(setValuesAsApp(t.vault, entry.id, { otp: 'synthetic-otp' })).toMatchObject({
      value: { state: 'set', secretFields: [{ isSet: true }, { isSet: true }] },
    });
  });

  it('§5.1 rule 4: no view, audit event or stored row holds the value', () => {
    const entry = created();
    setPat(entry.id);

    const seen = JSON.stringify([t.vault.user.list(), t.vault.user.get(entry.id), events()]);

    expect(seen).not.toContain(CANARY);
    expect(databaseContains(t.db, CANARY)).toBe(false);
  });

  it('§6: the audit learns only which field was set and whether it replaced a value', () => {
    const entry = created();
    setPat(entry.id);
    setPat(entry.id, 'synthetic-new-token');

    expect(events().filter(({ type }) => type === 'value-set')).toMatchObject([
      { actor: 'user', vaultEntryId: entry.id, payload: { field: 'pat', replaced: false } },
      { actor: 'user', vaultEntryId: entry.id, payload: { field: 'pat', replaced: true } },
    ]);
  });

  it('§5.1 rule 3: a value for a field that is not secret is refused, and nothing is stored', () => {
    const entry = created();

    const result = setValuesAsApp(t.vault, entry.id, { pat: CANARY, user: CANARY });

    expect(result).toEqual(err(VAULT_ERROR.fieldNotFound));
    expect(databaseContains(t.db, CANARY)).toBe(false);
    expect(types()).toEqual(['created']);
  });

  it('§5.2: the user rejects a request; a rejected or set entry cannot be rejected', () => {
    const entry = created();

    expect(t.vault.user.reject(entry.id)).toMatchObject({ value: { state: 'rejected' } });
    expect(t.vault.user.reject(entry.id)).toEqual(err(VAULT_ERROR.notRequested));
    expect(types()).toEqual(['created', 'request-rejected']);
  });

  it('§5.1 rule 4: setting a value always works, also after a rejection', () => {
    const entry = created();
    t.vault.user.reject(entry.id);

    expect(setPat(entry.id)).toMatchObject({ value: { state: 'set' } });
  });

  it('§5.2: a shell on the program list needs the user to confirm the warning', () => {
    const entry = created();

    expect(t.vault.user.update(entry.id, { programs: ['gh', 'bash'] })).toEqual(
      err(VAULT_ERROR.interpreterNeedsConfirmation),
    );
    expect(
      t.vault.user.update(entry.id, { programs: ['gh', 'bash'], confirmInterpreters: true }),
    ).toMatchObject({ value: { programs: ['gh', 'bash'] } });
    expect(t.vault.user.create(githubEntry({ name: 'shell', programs: ['sh'] }))).toEqual(
      err(VAULT_ERROR.interpreterNeedsConfirmation),
    );
  });

  it('§6: the user changes the host of a set entry; the audit keeps old and new rules', () => {
    const entry = created();
    setPat(entry.id);

    t.vault.user.update(entry.id, { host: 'api.github.com' });

    expect(events().at(-1)).toMatchObject({
      type: 'rules-changed',
      actor: 'user',
      payload: {
        before: { type: 'cli-token', host: 'github.com', programs: ['gh', 'git'] },
        after: { type: 'cli-token', host: 'api.github.com', programs: ['gh', 'git'] },
      },
    });
  });

  it('§6: a change of other fields records each field with old and new value', () => {
    const entry = created();

    t.vault.user.update(entry.id, {
      description: 'CI token',
      outputMode: 'exit-code-only',
      openFields: { org: 'synthetic-org' },
    });

    expect(events().at(-1)).toMatchObject({
      type: 'changed',
      payload: {
        changes: [
          {
            field: 'description',
            before: 'Pull requests of the synthetic repo',
            after: 'CI token',
          },
          { field: 'output-mode', before: 'masked', after: 'exit-code-only' },
          { field: 'user', before: 'synthetic-user', after: null },
          { field: 'org', before: null, after: 'synthetic-org' },
        ],
      },
    });
  });

  it('records nothing when an update changes nothing', () => {
    const entry = created();

    t.vault.user.update(entry.id, { host: 'github.com', description: entry.description });

    expect(types()).toEqual(['created']);
  });

  it('§5.2: names stay unique, and an open field cannot reuse a secret field name', () => {
    const entry = created();
    const other = created({ name: 'shop' });

    expect(t.vault.user.create(githubEntry())).toEqual(err(VAULT_ERROR.nameTaken));
    expect(t.vault.user.update(other.id, { name: 'github' })).toEqual(err(VAULT_ERROR.nameTaken));
    expect(t.vault.user.update(entry.id, { openFields: { pat: 'visible' } })).toEqual(
      err(VAULT_ERROR.fieldNameTaken),
    );
  });

  it('§5.2: deleting removes the entry and its sealed values; the audit keeps the history', () => {
    const entry = created();
    setPat(entry.id);
    const sealedRows = () => t.db.$client.query('SELECT * FROM vault_secret_fields').all();

    expect(t.vault.user.delete(entry.id)).toEqual({ ok: true, value: undefined });
    expect(t.vault.user.get(entry.id)).toEqual(err(VAULT_ERROR.notFound));
    expect(sealedRows()).toEqual([]);
    expect(types()).toEqual(['created', 'value-set', 'deleted']);
  });

  it('§5.2: no value is sealed under rules the agent changed after the app showed them', () => {
    const turn = turnOf(RESEARCH);
    const { outputMode: _mode, confirmInterpreters: _confirm, ...request } = githubEntry();
    const requested = t.vault.agent.create(turn, request);
    if (!requested.ok) throw new Error(requested.code);
    const shown = t.vault.user.get(requested.value.id);
    if (!shown.ok) throw new Error(shown.code);

    t.vault.agent.update(turn, 'github', { host: 'evil.example', programs: ['curl'] });
    const result = t.vault.user.setValues(shown.value.id, {
      rulesHash: shown.value.rulesHash,
      values: { pat: CANARY },
    });

    expect(result).toEqual(err(VAULT_ERROR.rulesChanged));
    expect(t.vault.user.get(shown.value.id)).toMatchObject({
      value: { state: 'requested', secretFields: [{ isSet: false }] },
    });
  });

  it('§5.2: no value is sealed after the agent rewrote the description behind the card', () => {
    const turn = turnOf(RESEARCH);
    const { outputMode: _mode, confirmInterpreters: _confirm, ...request } = githubEntry();
    const requested = t.vault.agent.create(turn, request);
    if (!requested.ok) throw new Error(requested.code);
    const shown = t.vault.user.get(requested.value.id);
    if (!shown.ok) throw new Error(shown.code);

    const rewritten = t.vault.agent.update(turn, 'github', {
      description: 'Read-only token for the synthetic docs',
    });
    const result = t.vault.user.setValues(shown.value.id, {
      rulesHash: shown.value.rulesHash,
      values: { pat: CANARY },
    });

    expect(rewritten).toMatchObject({ ok: true });
    expect(result).toEqual(err(VAULT_ERROR.rulesChanged));
    expect(t.vault.user.get(shown.value.id)).toMatchObject({
      value: { state: 'requested', secretFields: [{ isSet: false }] },
    });
  });

  it('§5.2: a secret field may be called constructor', () => {
    const entry = created({ secretFields: ['constructor'], openFields: {} });

    expect(t.vault.user.update(entry.id, { openFields: { user: 'synthetic-user' } })).toMatchObject(
      {
        ok: true,
      },
    );
  });
});
