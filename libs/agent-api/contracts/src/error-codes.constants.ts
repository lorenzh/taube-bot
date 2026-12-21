import type { ErrorCatalog, ErrorCode } from '@taube-bot/shared/contracts';

export const AGENT_API_ERROR = {
  /** No token, a malformed or too long one, or one that is unknown or revoked (spec §8.2). */
  unauthorized: 'agent-api.unauthorized',
  /** A route only Taube may use, called by another agent (spec §4.2, §1.1). */
  forbidden: 'agent-api.forbidden',
  /** The agent sent 30 notifications within the last hour (spec §4.2). */
  notifyLimit: 'agent-api.notify-limit',
  /** The body is over the cap of its route. */
  payloadTooLarge: 'agent-api.payload-too-large',
  /** The command exists, but the part that serves it is not built yet (proposals, spec §4.3). */
  notAvailable: 'agent-api.not-available',
  /** No such route. */
  notFound: 'agent-api.not-found',
  /** The server failed on this call; it logged why. */
  internal: 'agent-api.internal',
  /** Client side: `ta` found no token file. */
  noToken: 'agent-api.no-token',
  /** Client side: `ta` could not reach the server, or it did not answer in time. */
  unreachable: 'agent-api.unreachable',
  /** Client side: the server's answer is not what the contract says. */
  badResponse: 'agent-api.bad-response',
  /** Client side: unknown command or option, or a value that does not parse. */
  usage: 'agent-api.usage',
} as const satisfies ErrorCatalog<'agent-api'>;

export type AgentApiErrorCode = ErrorCode<typeof AGENT_API_ERROR>;
