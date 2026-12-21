import type { SubagentTarget } from '@taube-bot/agents/contracts';
import { DEFAULT_MAX_SESSIONS } from '@taube-bot/runtime/server-domain';
import { createAgentsRoutes } from '@taube-bot/agents/server-api';
import { openAgents, type AgentsService } from '@taube-bot/agents/server-domain';
import type { Database } from '@taube-bot/platform/db';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { Hono, MiddlewareHandler } from 'hono';

export const AGENTS_PATH = '/api/agents';

export interface AgentsStart {
  readonly startNewSession: (id: AgentId) => void;
  readonly targets?: () => SubagentTarget[];
  readonly db: Database;
  /** `DATA` (spec §3.1). */
  readonly dataDir: string;
  readonly clock: Clock;
  readonly logger: Logger;
  /** Session check in front of the routes. */
  readonly guard: MiddlewareHandler;
  /** Answered by the container control; a running turn blocks changes (spec §9.1). */
  readonly isTurnRunning: (id: AgentId) => boolean;
}

export interface StartedAgents {
  readonly service: AgentsService;
  readonly routes: Hono;
}

/**
 * Wires the agents domain and makes sure the built-in agent Taube exists (spec §9.1).
 * Other domains register their cleanup with `service.onDelete`.
 */
export function startAgents({ guard, ...setup }: AgentsStart): StartedAgents {
  const service = openAgents({ ...setup, maxSessions: DEFAULT_MAX_SESSIONS });
  service.ensureTaube();
  return { service, routes: createAgentsRoutes({ service, guard, targets: setup.targets }) };
}
