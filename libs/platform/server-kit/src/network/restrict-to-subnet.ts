import type { Context, MiddlewareHandler } from 'hono';
import { ipRestriction } from 'hono/ip-restriction';

/** What Bun passes to `fetch` as its second argument and Hono exposes as `c.env`. */
export interface RequestIpSource {
  requestIP(request: Request): { address: string } | null;
}

/** Without `AGENT_SUBNET` (development, test) only the local machine may call. */
const LOOPBACK = ['127.0.0.1', '::1'];

/** An empty address makes Hono's middleware answer 403. */
function remoteAddress(c: Context): string {
  // Called on the server object: `requestIP` needs its `this`.
  const server = c.env as RequestIpSource;
  return server.requestIP(c.req.raw)?.address ?? '';
}

/**
 * Answers 403 to every request whose remote address is outside `subnet` (a CIDR
 * such as `172.20.0.0/16`). Spec §8.2: the agent API accepts only requests from
 * the subnet of the `agents` network. IPv4-mapped IPv6 addresses are matched as IPv4.
 */
export function restrictToSubnet(subnet: string | undefined): MiddlewareHandler {
  return ipRestriction(remoteAddress, { allowList: subnet === undefined ? LOOPBACK : [subnet] });
}
