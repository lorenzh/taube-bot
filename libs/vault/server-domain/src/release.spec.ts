import { beforeEach, describe, expect, it } from 'bun:test';
import { err, type VaultEntryId } from '@taube-bot/shared/contracts';
import { VAULT_ERROR } from '@taube-bot/vault/contracts';
import {
  CANARY,
  createTestVault,
  githubEntry,
  MAIL,
  RESEARCH,
  setValuesAsApp,
  type TestVault,
} from './testing';

const GH_PAT = [{ entry: 'github', field: 'pat' }];

let t: TestVault;
let id: VaultEntryId;

beforeEach(() => {
  t = createTestVault();
  const entry = t.vault.user.create(githubEntry({ secretFields: ['pat', 'otp'] }));
  if (!entry.ok) throw new Error(entry.code);
  id = entry.value.id;
  t.vault.user.assign(id, RESEARCH);
});

const setBoth = (vault = t.vault) =>
  setValuesAsApp(vault, id, { pat: CANARY, otp: 'synthetic-otp' });

describe('release', () => {
  it('§5.3: gives vault run the value with the program list and output mode', () => {
    setBoth();

    const released = t.vault.release(RESEARCH, GH_PAT);
    if (!released.ok) throw new Error(released.code);

    expect(released.value).toMatchObject([
      { ref: GH_PAT[0], entryId: id, programs: ['gh', 'git'], outputMode: 'masked' },
    ]);
    expect(released.value[0]?.value.reveal()).toBe(CANARY);
  });

  it('§5: a requested entry answers value-missing', () => {
    setValuesAsApp(t.vault, id, { pat: CANARY });

    expect(t.vault.release(RESEARCH, GH_PAT)).toEqual(err(VAULT_ERROR.valueMissing));
  });

  it('§5.1 rule 1: an entry that is not assigned to the agent is not found', () => {
    setBoth();

    expect(t.vault.release(MAIL, GH_PAT)).toEqual(err(VAULT_ERROR.notFound));
  });

  it('§5.1 rule 1: a revoked entry is no longer released', () => {
    setBoth();
    t.vault.user.revoke(id, RESEARCH);

    expect(t.vault.release(RESEARCH, GH_PAT)).toEqual(err(VAULT_ERROR.notFound));
  });

  it('§5.3: a field the entry does not have is field-not-found', () => {
    setBoth();

    expect(t.vault.release(RESEARCH, [{ entry: 'github', field: 'user' }])).toEqual(
      err(VAULT_ERROR.fieldNotFound),
    );
  });

  it('§5.4: values swapped between fields in the database do not decrypt', () => {
    setBoth();
    t.db.$client.run(
      `UPDATE vault_secret_fields SET sealed = (SELECT sealed FROM vault_secret_fields
       WHERE name = 'otp') WHERE name = 'pat'`,
    );

    expect(t.vault.release(RESEARCH, GH_PAT)).toEqual(err(VAULT_ERROR.decryptFailed));
  });

  it('§5.4: after key loss the values must be set again, and the app lists the entry', () => {
    setBoth();
    const withNewKey = createTestVault(Buffer.alloc(32, 8), t.db);

    expect(withNewKey.vault.release(RESEARCH, GH_PAT)).toEqual(err(VAULT_ERROR.keyLost));
    expect(withNewKey.vault.user.list()).toMatchObject([
      { name: 'github', keyLost: true, secretFields: [{ isSet: false, keyLost: true }, {}] },
    ]);

    setBoth(withNewKey.vault);

    expect(withNewKey.vault.user.list()).toMatchObject([{ keyLost: false }]);
    expect(withNewKey.vault.release(RESEARCH, GH_PAT)).toMatchObject({ ok: true });
  });
});
