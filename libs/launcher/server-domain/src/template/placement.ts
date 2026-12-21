import {
  containerTarget,
  LAUNCHER_ERROR,
  TAUBE_AGENT_ID,
  type ContainerName,
  type LoginBackend,
  type Role,
} from '@taube-bot/platform/launcher-contracts';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';

/** A container name together with the role that fits it. */
export type Placement =
  | { readonly role: 'taube' | 'agent'; readonly agentId: AgentId }
  | { readonly role: `login-${LoginBackend}` };

/**
 * Checks that the role fits the name: `agent-taube` has role `taube`, every other
 * `agent-<id>` role `agent`, `login-<backend>` role `login-<backend>`. So no other
 * agent gets the read view of all workspaces at `/agents` (spec §1, §3.2).
 */
export function placementFor(
  name: ContainerName,
  role: Role,
): Result<Placement, typeof LAUNCHER_ERROR.roleMismatch> {
  const target = containerTarget(name);
  if (target.kind === 'login') {
    const loginRole = `login-${target.backend}` as const;
    return role === loginRole ? ok({ role: loginRole }) : err(LAUNCHER_ERROR.roleMismatch);
  }
  const expected = target.agentId === TAUBE_AGENT_ID ? 'taube' : 'agent';
  return role === expected
    ? ok({ role: expected, agentId: target.agentId })
    : err(LAUNCHER_ERROR.roleMismatch);
}
