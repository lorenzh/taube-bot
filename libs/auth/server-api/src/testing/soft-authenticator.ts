// Test helper; not part of the public API. A software WebAuthn authenticator with one
// P-256 key per credential and attestation "none", enough for the passkey ceremonies.
import { isoCBOR } from '@simplewebauthn/server/helpers';

const FLAG_USER_PRESENT = 0x01;
const FLAG_USER_VERIFIED = 0x04;
const FLAG_ATTESTED_DATA = 0x40;
const COSE_KEY = { kty: 1, alg: 3, crv: -1, x: -2, y: -3 } as const;
const COSE_EC2 = 2;
const COSE_ES256 = -7;
const COSE_P256 = 1;
const CREDENTIAL_ID_BYTES = 16;
const AAGUID = new Uint8Array(16);
const DER_SEQUENCE = 0x30;
const DER_INTEGER = 0x02;
const HIGH_BIT = 0x80;

interface Credential {
  readonly keys: CryptoKeyPair;
  counter: number;
}

export interface SoftAuthenticator {
  register(options: { challenge: string }): Promise<Record<string, unknown>>;
  authenticate(
    options: { challenge: string },
    credentialId?: string,
  ): Promise<Record<string, unknown>>;
  /** From now on only checks presence, as a security key whose PIN was skipped. */
  skipVerification(): void;
}

type Bytes = Uint8Array<ArrayBuffer>;

const base64url = (bytes: Bytes) => Buffer.from(bytes).toString('base64url');
const fromBase64url = (text: string): Bytes => new Uint8Array(Buffer.from(text, 'base64url'));
const utf8 = (text: string): Bytes => new Uint8Array(Buffer.from(text, 'utf8'));

function concat(parts: readonly Bytes[]): Bytes {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const sha256 = async (data: Bytes): Promise<Bytes> =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', data));

const uint32 = (value: number) => {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value);
  return bytes;
};

const uint16 = (value: number) => {
  const bytes = new Uint8Array(2);
  new DataView(bytes.buffer).setUint16(0, value);
  return bytes;
};

function derInteger(raw: Bytes): Bytes {
  let start = 0;
  while (start < raw.length - 1 && raw[start] === 0) start += 1;
  const trimmed = raw.slice(start);
  const value = (trimmed[0] ?? 0) & HIGH_BIT ? concat([new Uint8Array([0]), trimmed]) : trimmed;
  return concat([new Uint8Array([DER_INTEGER, value.length]), value]);
}

/** WebCrypto signs ECDSA as raw r||s; WebAuthn expects DER. */
function toDer(raw: Bytes): Bytes {
  const half = raw.length / 2;
  const body = concat([derInteger(raw.slice(0, half)), derInteger(raw.slice(half))]);
  return concat([new Uint8Array([DER_SEQUENCE, body.length]), body]);
}

async function coseKey(publicKey: CryptoKey): Promise<Bytes> {
  const jwk = await crypto.subtle.exportKey('jwk', publicKey);
  return isoCBOR.encode(
    new Map<number, number | Uint8Array>([
      [COSE_KEY.kty, COSE_EC2],
      [COSE_KEY.alg, COSE_ES256],
      [COSE_KEY.crv, COSE_P256],
      [COSE_KEY.x, fromBase64url(jwk.x ?? '')],
      [COSE_KEY.y, fromBase64url(jwk.y ?? '')],
    ]),
  );
}

function clientData(type: string, challenge: string, origin: string): Bytes {
  return utf8(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
}

interface Relying {
  readonly origin: string;
  readonly rpId: string;
  /** `false` for an authenticator that only checks presence, without PIN or biometrics. */
  readonly userVerified?: boolean;
}

const verifiedFlag = ({ userVerified = true }: Relying) => (userVerified ? FLAG_USER_VERIFIED : 0);

async function attestationObject(
  relying: Relying,
  rawId: Bytes,
  publicKey: CryptoKey,
): Promise<Bytes> {
  const flags = FLAG_USER_PRESENT | verifiedFlag(relying) | FLAG_ATTESTED_DATA;
  const authData = concat([
    await sha256(utf8(relying.rpId)),
    new Uint8Array([flags]),
    uint32(0),
    AAGUID,
    uint16(rawId.length),
    rawId,
    await coseKey(publicKey),
  ]);
  return isoCBOR.encode(
    new Map<string, unknown>([
      ['fmt', 'none'],
      ['attStmt', new Map()],
      ['authData', authData],
    ]) as Parameters<typeof isoCBOR.encode>[0],
  ) as Bytes;
}

async function assertion(
  relying: Relying,
  challenge: string,
  credential: Credential,
): Promise<Record<string, string>> {
  const authData = concat([
    await sha256(utf8(relying.rpId)),
    new Uint8Array([FLAG_USER_PRESENT | verifiedFlag(relying)]),
    uint32(credential.counter),
  ]);
  const data = clientData('webauthn.get', challenge, relying.origin);
  const signed = concat([authData, await sha256(data)]);
  const algorithm = { name: 'ECDSA', hash: 'SHA-256' };
  const raw = await crypto.subtle.sign(algorithm, credential.keys.privateKey, signed);
  return {
    clientDataJSON: base64url(data),
    authenticatorData: base64url(authData),
    signature: base64url(toDer(new Uint8Array(raw))),
  };
}

const publicKeyCredential = (id: string, response: Record<string, unknown>) => ({
  id,
  rawId: id,
  type: 'public-key',
  response,
  clientExtensionResults: {},
  authenticatorAttachment: 'platform',
});

export function createSoftAuthenticator(initial: Relying): SoftAuthenticator {
  const credentials = new Map<string, Credential>();
  let relying = initial;
  return {
    skipVerification() {
      relying = { ...relying, userVerified: false };
    },
    async register({ challenge }) {
      const algorithm = { name: 'ECDSA', namedCurve: 'P-256' };
      const keys = await crypto.subtle.generateKey(algorithm, true, ['sign']);
      const rawId = crypto.getRandomValues(new Uint8Array(CREDENTIAL_ID_BYTES));
      const id = base64url(rawId);
      credentials.set(id, { keys, counter: 0 });
      return publicKeyCredential(id, {
        clientDataJSON: base64url(clientData('webauthn.create', challenge, relying.origin)),
        attestationObject: base64url(await attestationObject(relying, rawId, keys.publicKey)),
        transports: ['internal'],
      });
    },
    async authenticate({ challenge }, credentialId = [...credentials.keys()][0] ?? '') {
      const credential = credentials.get(credentialId);
      if (credential === undefined) throw new Error(`unknown credential ${credentialId}`);
      credential.counter += 1;
      return publicKeyCredential(credentialId, await assertion(relying, challenge, credential));
    },
  };
}
