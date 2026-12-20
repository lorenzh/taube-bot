import { restrictToSubnet, type RequestIpSource } from '@taube-bot/platform/server-kit';
import { Hono } from 'hono';

export const AGENT_HEALTH_PATH = '/agent/health';

export interface AgentAppOptions {
  /** CIDR of the `agents` Docker network; unset in development and test. */
  readonly agentSubnet: string | undefined;
}

/** The agent API on its own port, for agent containers only (spec §8.2). */
export function createAgentApp({
  agentSubnet,
}: AgentAppOptions): Hono<{ Bindings: RequestIpSource }> {
  const app = new Hono<{ Bindings: RequestIpSource }>();
  app.use(restrictToSubnet(agentSubnet));
  app.get(AGENT_HEALTH_PATH, (c) => c.json({ status: 'ok' }));
  return app;
}
