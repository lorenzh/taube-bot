import { describe, expect, it } from 'bun:test';
import { AGENT_HEALTH_PATH, createAgentApp } from './agent-app';

const SUBNET = '172.20.0.0/16';

const serverAt = (address: string) => ({ requestIP: () => ({ address }) });

describe('createAgentApp', () => {
  it('§8.2: answers the health check for a request from the agents subnet', async () => {
    const app = createAgentApp({ agentSubnet: SUBNET });

    const response = await app.request(AGENT_HEALTH_PATH, {}, serverAt('172.20.0.7'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('§8.2: the agent API accepts only requests from the agents subnet', async () => {
    const app = createAgentApp({ agentSubnet: SUBNET });

    const response = await app.request(AGENT_HEALTH_PATH, {}, serverAt('203.0.113.9'));

    expect(response.status).toBe(403);
  });
});
