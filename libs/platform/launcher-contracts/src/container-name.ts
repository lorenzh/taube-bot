import { AgentId } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { LOGIN_BACKENDS, type LoginBackend } from './roles.constants';

const AGENT_PREFIX = 'agent-';
const LOGIN_PREFIX = 'login-';

/**
 * An agent ID becomes part of the name and of host paths (`workspaces/<id>`),
 * so it is a lowercase slug, never holding `/` or `.`.
 */
const AGENT_NAME = /^agent-[a-z0-9][a-z0-9-]{0,62}$/;
const LOGIN_NAME = new RegExp(`^login-(${LOGIN_BACKENDS.join('|')})$`);

/**
 * Name of a container the launcher manages: `agent-<id>` or `login-<backend>`.
 * Every other name, such as `nginx` or `server`, is out of reach (spec §8.1).
 */
export const ContainerName = z
  .string()
  .refine((name) => AGENT_NAME.test(name) || LOGIN_NAME.test(name), 'not a managed container')
  .brand<'ContainerName'>();
export type ContainerName = z.infer<typeof ContainerName>;

/** What a container name stands for. */
export type ContainerTarget =
  | { readonly kind: 'agent'; readonly agentId: AgentId }
  | { readonly kind: 'login'; readonly backend: LoginBackend };

export function agentContainerName(agentId: AgentId): ContainerName {
  return ContainerName.parse(`${AGENT_PREFIX}${agentId}`);
}

export function loginContainerName(backend: LoginBackend): ContainerName {
  return ContainerName.parse(`${LOGIN_PREFIX}${backend}`);
}

export function containerTarget(name: ContainerName): ContainerTarget {
  if (name.startsWith(AGENT_PREFIX)) {
    return { kind: 'agent', agentId: AgentId.parse(name.slice(AGENT_PREFIX.length)) };
  }
  return { kind: 'login', backend: z.enum(LOGIN_BACKENDS).parse(name.slice(LOGIN_PREFIX.length)) };
}
