import { describe, expect, it } from 'bun:test';
import { Hono } from 'hono';
import { clientAddress } from './client-address';
import type { RequestIpSource } from './restrict-to-subnet';

const EDGE_SUBNET = '172.21.0.0/16';
const NGINX = '172.21.0.2';

function serverAt(address: string): RequestIpSource {
  return { requestIP: () => ({ address }) };
}

function appFor(edgeSubnet: string | undefined): Hono<{ Bindings: RequestIpSource }> {
  const app = new Hono<{ Bindings: RequestIpSource }>();
  app.get('/ip', (c) => c.text(clientAddress(c, edgeSubnet)));
  return app;
}

async function addressSeen(options: {
  edgeSubnet: string | undefined;
  peer: string;
  forwardedFor?: string;
}): Promise<string> {
  const headers =
    options.forwardedFor === undefined ? {} : { 'x-forwarded-for': options.forwardedFor };
  const response = await appFor(options.edgeSubnet).request(
    '/ip',
    { headers },
    serverAt(options.peer),
  );
  return response.text();
}

describe('clientAddress', () => {
  it('§11.5: takes the address nginx appended when the peer is in the edge network', async () => {
    const seen = await addressSeen({
      edgeSubnet: EDGE_SUBNET,
      peer: NGINX,
      forwardedFor: '10.9.9.9, 203.0.113.7',
    });

    expect(seen).toBe('203.0.113.7');
  });

  it('§11.5: ignores X-Forwarded-For from a peer outside the edge network', async () => {
    const seen = await addressSeen({
      edgeSubnet: EDGE_SUBNET,
      peer: '198.51.100.4',
      forwardedFor: '203.0.113.7',
    });

    expect(seen).toBe('198.51.100.4');
  });

  it('§11.5: trusts no forwarded header without an edge subnet', async () => {
    const seen = await addressSeen({
      edgeSubnet: undefined,
      peer: '127.0.0.1',
      forwardedFor: '203.0.113.7',
    });

    expect(seen).toBe('127.0.0.1');
  });

  it('§11.5: uses the peer when nginx sends no forwarded header', async () => {
    const seen = await addressSeen({ edgeSubnet: EDGE_SUBNET, peer: NGINX });

    expect(seen).toBe(NGINX);
  });
});
