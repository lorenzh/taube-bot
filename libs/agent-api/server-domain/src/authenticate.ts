import {
  AGENT_API_ERROR,
  AGENT_API_LIMITS,
  AGENT_TOKEN_SCHEME,
} from '@taube-bot/agent-api/contracts';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import type { AgentApiDependencies } from './agent-api-dependencies';

/** The server issues base64url tokens (32 random bytes); anything else is no token. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]+$/;

type Unauthorized = typeof AGENT_API_ERROR.unauthorized;

/**
 * The agent a call belongs to, from its `Authorization: Bearer <token>` header (spec §8.2).
 * A token over the length cap or with other characters is refused before it is hashed.
 */
export function authenticate(
  { verifyToken }: Pick<AgentApiDependencies, 'verifyToken'>,
  header: string | undefined,
): Result<AgentId, Unauthorized> {
  const prefix = `${AGENT_TOKEN_SCHEME} `;
  if (header === undefined || !header.startsWith(prefix)) return err(AGENT_API_ERROR.unauthorized);
  const token = header.slice(prefix.length);
  const wellFormed = token.length <= AGENT_API_LIMITS.tokenMaxLength && TOKEN_PATTERN.test(token);
  const agentId = wellFormed ? verifyToken(token) : undefined;
  return agentId === undefined ? err(AGENT_API_ERROR.unauthorized) : ok(agentId);
}
