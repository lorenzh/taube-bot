import { err, ok, type Result, type VaultEntryId } from '@taube-bot/shared/contracts';
import { VAULT_ERROR } from '@taube-bot/vault/contracts';
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  createSecretKey,
  randomBytes,
  type KeyObject,
} from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
/** AES-256 takes a key of 32 bytes. */
export const VAULT_KEY_BYTES = 32;
/** First byte of every sealed value; a new format gets a new version. */
const FORMAT_VERSION = 1;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = 1 + IV_BYTES + TAG_BYTES;
/** Domain of the AAD and the key ID, so neither can be mistaken for other data. */
const AAD_LABEL = 'taube-bot/vault/v1';
const KEY_ID_LABEL = 'taube-bot/vault/key-id/v1';
const KEY_ID_HEX_CHARS = 32;

/** What a value is bound to: its entry and its field (spec §5.4). */
export interface SealBinding {
  readonly entryId: VaultEntryId;
  readonly field: string;
}

/**
 * The vault key in use. It seals and opens values; the key itself never leaves it.
 * Layout of a sealed value: version (1 byte), IV (12), GCM tag (16), ciphertext.
 */
export interface VaultCipher {
  /**
   * Names the key without revealing it (an HMAC of a fixed label). Stored with each value:
   * a value whose key ID differs was sealed with a key the server no longer has (§5.4).
   */
  readonly keyId: string;
  seal(plain: string, binding: SealBinding): Buffer;
  /** Fails for a value that was changed, cut, or sealed for another entry, field or key. */
  open(sealed: Uint8Array, binding: SealBinding): Result<string, typeof VAULT_ERROR.decryptFailed>;
}

/**
 * Additional data of a value: entry ID and field name as a JSON array, which keeps the
 * two apart whatever characters they hold.
 */
function aadOf({ entryId, field }: SealBinding): Buffer {
  return Buffer.from(JSON.stringify([AAD_LABEL, entryId, field]), 'utf8');
}

function seal(key: KeyObject, plain: string, binding: SealBinding): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(aadOf(binding));
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return Buffer.concat([Buffer.from([FORMAT_VERSION]), iv, cipher.getAuthTag(), ciphertext]);
}

function open(key: KeyObject, sealed: Uint8Array, binding: SealBinding): string | undefined {
  const bytes = Buffer.from(sealed);
  if (bytes.length < HEADER_BYTES || bytes[0] !== FORMAT_VERSION) return undefined;
  const iv = bytes.subarray(1, 1 + IV_BYTES);
  const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  decipher.setAAD(aadOf(binding));
  decipher.setAuthTag(bytes.subarray(1 + IV_BYTES, HEADER_BYTES));
  try {
    const plain = Buffer.concat([decipher.update(bytes.subarray(HEADER_BYTES)), decipher.final()]);
    return plain.toString('utf8');
  } catch {
    // GCM refuses the tag: changed, cut, or bound to another entry, field or key.
    return undefined;
  }
}

/**
 * Builds the cipher from `VAULT_KEY_BYTES` key bytes; sealing throws for another length.
 * The caller should drop its copy of the bytes.
 */
export function createVaultCipher(keyBytes: Uint8Array): VaultCipher {
  const key = createSecretKey(keyBytes);
  const keyId = createHmac('sha256', key)
    .update(KEY_ID_LABEL)
    .digest('hex')
    .slice(0, KEY_ID_HEX_CHARS);
  return {
    keyId,
    seal: (plain, binding) => seal(key, plain, binding),
    open(sealed, binding) {
      const plain = open(key, sealed, binding);
      return plain === undefined ? err(VAULT_ERROR.decryptFailed) : ok(plain);
    },
  };
}
