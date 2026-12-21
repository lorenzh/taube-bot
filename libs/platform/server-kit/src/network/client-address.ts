import type { Context } from 'hono';
import type { RequestIpSource } from './restrict-to-subnet';
import { isInSubnet } from './subnet';

/** Name of the header that carries the client address nginx saw. */
const FORWARDED_FOR = 'x-forwarded-for';

/** Address of the direct peer; empty when Bun cannot tell (no socket, e.g. in tests). */
function peerAddress(c: Context): string {
  // Called on the server object: `requestIP` needs its `this`.
  const server = c.env as RequestIpSource;
  return server.requestIP(c.req.raw)?.address ?? '';
}

/** nginx appends the address it saw (`$proxy_add_x_forwarded_for`), so the last entry is its own. */
function lastForwarded(header: string | undefined): string | undefined {
  const last = header?.split(',').at(-1)?.trim();
  return last === '' ? undefined : last;
}

/**
 * Address of the client of a request to the app API. Spec §11.5: `X-Forwarded-*` is
 * trusted only when the direct peer is in the `edge` network (nginx); any other peer
 * is the client itself, whatever headers it sends.
 */
export function clientAddress(c: Context, edgeSubnet: string | undefined): string {
  const peer = peerAddress(c);
  if (edgeSubnet === undefined || !isInSubnet(peer, edgeSubnet)) return peer;
  return lastForwarded(c.req.header(FORWARDED_FOR)) ?? peer;
}
