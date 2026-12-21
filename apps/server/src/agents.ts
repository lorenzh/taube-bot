import { createAgentsRoutes } from '@taube-bot/agents/server-api';
import { openAgents, type AgentDeletionHook } from '@taube-bot/agents/server-domain';
import type { Database } from '@taube-bot/platform/db';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import type { Hono, MiddlewareHandler } from 'hono';

export const AGENTS_PATH = '/api/agents';

export interface AgentsStart {
  readonly db: Database;
  /** `DATA` (spec §3.1). */
  readonly dataDir: string;
  readonly clock: Clock;
  readonly logger: Logger;
  /** Session check in front of the routes. */
  readonly guard: MiddlewareHandler;
  /** Cleanup of other domains when an agent is deleted, in this order (spec §9.1). */
  readonly deletionHooks?: readonly AgentDeletionHook[];
}

/** Wires the agents domain and makes sure the built-in agent Taube exists (spec §9.1). */
export function startAgents({
  db,
  dataDir,
  clock,
  logger,
  guard,
  deletionHooks = [],
}: AgentsStart): Hono {
  const service = openAgents({
    db,
    dataDir,
    clock,
    logger,
    // No turn can run before the container control exists; it answers this port then.
    isTurnRunning: () => false,
  });
  for (const hook of deletionHooks) service.onDelete(hook);
  service.ensureTaube();
  return createAgentsRoutes({ service, guard });
}
