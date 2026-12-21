import { err, ok, type Result } from '@taube-bot/shared/contracts';
import { VAULT_ERROR } from '@taube-bot/vault/contracts';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createVaultCipher, VAULT_KEY_BYTES, type VaultCipher } from './vault-cipher';

/**
 * File in the secrets directory with the vault key (spec §3.1, §5.4): outside `DATA` and
 * outside the backup; Compose mounts it at `/run/secrets/vault.key`.
 */
export const VAULT_KEY_FILE = 'vault.key';

/** `openssl rand -hex 32` writes the key as 64 hex digits (docs/host-setup.md). */
const HEX_KEY = new RegExp(`^[0-9a-fA-F]{${VAULT_KEY_BYTES * 2}}$`);

function readKeyFile(secretsDir: string): string {
  try {
    return readFileSync(join(secretsDir, VAULT_KEY_FILE), 'utf8').trim();
  } catch {
    return '';
  }
}

/**
 * Reads `<secretsDir>/vault.key` once at server start. A missing, unreadable or malformed
 * key is `vault.key-missing`; the result never carries the file's content.
 *
 * Key loss (spec §5.4): values cannot be recovered without the key that sealed them. With a
 * new key every value must be set again; the vault marks entries whose values carry another
 * key ID as `keyLost`, and the app lists them.
 */
export function loadVaultKey(
  secretsDir: string,
): Result<VaultCipher, typeof VAULT_ERROR.keyMissing> {
  const hex = readKeyFile(secretsDir);
  if (!HEX_KEY.test(hex)) return err(VAULT_ERROR.keyMissing);
  const bytes = Buffer.from(hex, 'hex');
  const cipher = createVaultCipher(bytes);
  bytes.fill(0);
  return ok(cipher);
}
