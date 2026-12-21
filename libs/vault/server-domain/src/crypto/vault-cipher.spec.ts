import { describe, expect, it } from 'bun:test';
import { err, VaultEntryId } from '@taube-bot/shared/contracts';
import { VAULT_ERROR } from '@taube-bot/vault/contracts';
import { inspect } from 'node:util';
import { ReleasedValue } from './released-value';
import { createVaultCipher, type SealBinding } from './vault-cipher';

const KEY = Buffer.alloc(32, 7);
const OTHER_KEY = Buffer.alloc(32, 9);
const CANARY = 'synthetic-canary-3f9a1c';
const GITHUB = VaultEntryId.parse('entry-github');
const SHOP = VaultEntryId.parse('entry-shop');
const PAT: SealBinding = { entryId: GITHUB, field: 'pat' };
const FAILED = err(VAULT_ERROR.decryptFailed);

describe('createVaultCipher', () => {
  const cipher = createVaultCipher(KEY);

  it('§5.4: opens what it sealed for the same entry and field', () => {
    expect(cipher.open(cipher.seal(CANARY, PAT), PAT)).toEqual({ ok: true, value: CANARY });
  });

  it('§5.4: the sealed value holds no plain text, and each seal uses a new IV', () => {
    const first = cipher.seal(CANARY, PAT);
    const second = cipher.seal(CANARY, PAT);

    expect(first.includes(Buffer.from(CANARY))).toBe(false);
    expect(first.equals(second)).toBe(false);
  });

  it('§5.4: a value moved to another entry does not open (wrong AAD)', () => {
    const sealed = cipher.seal(CANARY, PAT);

    expect(cipher.open(sealed, { entryId: SHOP, field: 'pat' })).toEqual(FAILED);
  });

  it('§5.4: values swapped between two fields of one entry do not open', () => {
    const pat = cipher.seal(CANARY, PAT);
    const password = cipher.seal('synthetic-password', { entryId: GITHUB, field: 'password' });

    expect(cipher.open(pat, { entryId: GITHUB, field: 'password' })).toEqual(FAILED);
    expect(cipher.open(password, PAT)).toEqual(FAILED);
  });

  it('§5.4: a value sealed with another key does not open', () => {
    const sealed = createVaultCipher(OTHER_KEY).seal(CANARY, PAT);

    expect(cipher.open(sealed, PAT)).toEqual(FAILED);
  });

  it.each([
    ['one byte cut off the end', (sealed: Buffer) => sealed.subarray(0, -1)],
    ['the ciphertext cut off', (sealed: Buffer) => sealed.subarray(0, 29)],
    ['the tag cut short', (sealed: Buffer) => sealed.subarray(0, 20)],
    ['an empty value', () => Buffer.alloc(0)],
  ])('§5.4: a truncated value does not open: %s', (_case, truncate) => {
    expect(cipher.open(truncate(cipher.seal(CANARY, PAT)), PAT)).toEqual(FAILED);
  });

  it('§5.4: a value with one flipped bit does not open', () => {
    const sealed = cipher.seal(CANARY, PAT);
    sealed[sealed.length - 1] = (sealed.at(-1) ?? 0) ^ 1;

    expect(cipher.open(sealed, PAT)).toEqual(FAILED);
  });

  it('§5.4: the key ID names the key without revealing it', () => {
    expect(createVaultCipher(KEY).keyId).toBe(cipher.keyId);
    expect(createVaultCipher(OTHER_KEY).keyId).not.toBe(cipher.keyId);
    expect(cipher.keyId).not.toContain(KEY.toString('hex').slice(0, 8));
  });
});

describe('ReleasedValue', () => {
  it('§5.4: shows a placeholder in strings, JSON and inspection, the value only on reveal', () => {
    const value = new ReleasedValue(CANARY);

    expect(value.reveal()).toBe(CANARY);
    expect(`${String(value)} ${JSON.stringify({ value })} ${inspect(value)}`).not.toContain(CANARY);
  });
});
