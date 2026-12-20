import { describe, expect, it } from 'bun:test';
import { Hono } from 'hono';
import { restrictToSubnet, type RequestIpSource } from './restrict-to-subnet';

const SUBNET = '172.20.0.0/16';

function serverAt(address: string | undefined): RequestIpSource {
  return { requestIP: () => (address === undefined ? null : { address }) };
}

function appFor(subnet: string | undefined): Hono<{ Bindings: RequestIpSource }> {
  const app = new Hono<{ Bindings: RequestIpSource }>();
  app.use(restrictToSubnet(subnet));
  app.get('/agent/health', (c) => c.json({ status: 'ok' }));
  return app;
}

describe('restrictToSubnet', () => {
  it('§8.2: accepts a request from inside the agents subnet', async () => {
    const response = await appFor(SUBNET).request('/agent/health', {}, serverAt('172.20.0.7'));

    expect(response.status).toBe(200);
  });

  it('§8.2: accepts an IPv4-mapped address of the agents subnet', async () => {
    const response = await appFor(SUBNET).request(
      '/agent/health',
      {},
      serverAt('::ffff:172.20.3.4'),
    );

    expect(response.status).toBe(200);
  });

  it('§8.2: rejects a request from outside the agents subnet with 403', async () => {
    const response = await appFor(SUBNET).request('/agent/health', {}, serverAt('192.168.1.20'));

    expect(response.status).toBe(403);
  });

  it('§8.2: rejects a request whose address is unknown', async () => {
    const response = await appFor(SUBNET).request('/agent/health', {}, serverAt(undefined));

    expect(response.status).toBe(403);
  });

  it('§8.2: accepts only loopback in development, where no subnet is set', async () => {
    const app = appFor(undefined);

    const local = await app.request('/agent/health', {}, serverAt('127.0.0.1'));
    const remote = await app.request('/agent/health', {}, serverAt('172.20.0.7'));

    expect([local.status, remote.status]).toEqual([200, 403]);
  });
});
