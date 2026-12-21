/** Backends that log in through a short-lived login container (spec §11.7). */
export const LOGIN_BACKENDS = ['codex', 'grok', 'claude'] as const;
export type LoginBackend = (typeof LOGIN_BACKENDS)[number];

/**
 * Roles of a container (spec §8.1). A role only picks one of the fixed mount sets
 * of spec §3.2: `taube` sees all workspaces at `/agents`, `agent` only its own,
 * a login role only the credentials folder of its backend.
 */
export const ROLES = ['taube', 'agent', 'login-codex', 'login-grok', 'login-claude'] as const;

/** Roles of agent containers; they count towards the agent memory budget (spec §8.4). */
export const AGENT_ROLES = ['taube', 'agent'] as const satisfies readonly (typeof ROLES)[number][];
export type AgentRole = (typeof AGENT_ROLES)[number];

/** The agent named Taube; only its container has the role `taube`. */
export const TAUBE_AGENT_ID = 'taube';
