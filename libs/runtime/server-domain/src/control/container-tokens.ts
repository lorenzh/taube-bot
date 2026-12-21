import type { RuntimeRepository } from '@taube-bot/runtime/server-data';
import type { AgentId } from '@taube-bot/shared/contracts';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { TOKEN_PATH } from './control.constants';

const TOKEN_BYTES = 32;

/**
 * Writes the token from stdin to `TOKEN_PATH` with mode 0400 (spec §8.2): `umask 0377`
 * creates the file readable by root only, and the rename replaces an old one at once.
 */
export const WRITE_TOKEN_ARGV = [
  'sh',
  '-c',
  `umask 0377 && cat > ${TOKEN_PATH}.new && mv -f ${TOKEN_PATH}.new ${TOKEN_PATH}`,
] as const;

/** The agent API's tokens: one per container start, only its hash in the database (spec §8.2). */
export interface ContainerTokens {
  /** A new token for the agent; it replaces the one before. */
  issue(agentId: AgentId): string;
  /** At every stop, delete and recreate; the agent API refuses the token from then on. */
  revoke(agentId: AgentId): void;
  /** The agent the token belongs to, or `undefined` for an unknown or revoked token. */
  verify(token: string): AgentId | undefined;
}

const sha256 = (token: string) => createHash('sha256').update(token).digest('hex');

/** Compares two hex SHA-256 hashes in constant time. */
function sameHash(stored: string, given: string): boolean {
  const [a, b] = [Buffer.from(stored, 'hex'), Buffer.from(given, 'hex')];
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createContainerTokens(repository: RuntimeRepository): ContainerTokens {
  return {
    issue(agentId) {
      const token = randomBytes(TOKEN_BYTES).toString('base64url');
      repository.saveTokenHash(agentId, sha256(token));
      return token;
    },
    revoke: (agentId) => repository.saveTokenHash(agentId, null),
    // The lookup goes by the SHA-256 of the token, so its timing says nothing about the token
    // itself; the hash is compared in constant time once more all the same.
    verify(token) {
      const hash = sha256(token);
      const row = repository.findByTokenHash(hash);
      if (row?.tokenHash == null || !sameHash(row.tokenHash, hash)) return undefined;
      return row.agentId;
    },
  };
}
