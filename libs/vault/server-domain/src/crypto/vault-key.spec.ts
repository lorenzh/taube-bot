import { afterEach, describe, expect, it } from 'bun:test';
import { VaultEntryId } from '@taube-bot/shared/contracts';
import { VAULT_ERROR } from '@taube-bot/vault/contracts';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createVaultCipher } from './vault-cipher';
import { loadVaultKey, VAULT_KEY_FILE } from './vault-key';

const HEX_KEY = '07'.repeat(32);
const dirs: string[] = [];

function secretsDir(content?: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'vault-key-'));
  dirs.push(dir);
  if (content !== undefined) writeFileSync(join(dir, VAULT_KEY_FILE), content);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
});

describe('loadVaultKey', () => {
  it('§3.1: reads the 64 hex digits that openssl rand -hex 32 writes', () => {
    const loaded = loadVaultKey(secretsDir(`${HEX_KEY}\n`));
    if (!loaded.ok) throw new Error(loaded.code);
    const binding = { entryId: VaultEntryId.parse('entry-github'), field: 'pat' };

    const sealed = createVaultCipher(Buffer.from(HEX_KEY, 'hex')).seal('synthetic', binding);

    expect(loaded.value.open(sealed, binding)).toEqual({ ok: true, value: 'synthetic' });
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['too short', '07'.repeat(16)],
    ['not hex', 'zz'.repeat(32)],
  ])('§5.4: a %s key file is vault.key-missing', (_case, content) => {
    expect(loadVaultKey(secretsDir(content))).toEqual({
      ok: false,
      code: VAULT_ERROR.keyMissing,
    });
  });
});
