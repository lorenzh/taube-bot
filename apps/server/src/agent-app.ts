import type { MigrationOutcome } from '@taube-bot/platform/db';
import { restrictToSubnet, type RequestIpSource } from '@taube-bot/platform/server-kit';
import { AGENT_API_BASE_PATH, errorBodyOf } from '@taube-bot/agent-api/contracts';
import { Hono } from 'hono';

export const AGENT_HEALTH_PATH = '/agent/health';

const SERVICE_UNAVAILABLE = 503;

export interface AgentAppOptions {
  /** CIDR of the `agents` Docker network; unset in development and test. */
  readonly agentSubnet: string | undefined;
  /** Result of the migrations at start; without a database every agent call fails. */
  readonly migration: MigrationOutcome;
  /** The agent API of `startAgentApi`, mounted at `/agent/v1`. */
  readonly routes?: Hono;
}

/** The agent API on its own port, for agent containers only (spec §8.2). */
export function createAgentApp({
  agentSubnet,
  migration,
  routes,
}: AgentAppOptions): Hono<{ Bindings: RequestIpSource }> {
  const app = new Hono<{ Bindings: RequestIpSource }>();
  app.use(restrictToSubnet(agentSubnet));
  if (!migration.ok) {
    const { code } = migration;
    // The `{error, code}` body of every agent API error, so `ta` can show it.
    app.all('*', (c) => c.json(errorBodyOf(code), SERVICE_UNAVAILABLE));
    return app;
  }
  app.get(AGENT_HEALTH_PATH, (c) => c.json({ status: 'ok' }));
  if (routes !== undefined) app.route(AGENT_API_BASE_PATH, routes);
  return app;
}
