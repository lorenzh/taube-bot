import { AGENT_API_ERROR } from '@taube-bot/agent-api/contracts';
import type { AgentApiService } from '@taube-bot/agent-api/server-domain';
import type { Logger } from '@taube-bot/platform/server-kit';
import type { MiddlewareHandler } from 'hono';
import { errorResponse } from './error-status';
import type { AgentApiEnv } from './route-helpers';

/**
 * Every agent route sits behind this check (spec §8.2): the container token in
 * `Authorization: Bearer`. A refused call is logged without the header.
 */
export function requireToken(
  service: AgentApiService,
  logger: Logger,
): MiddlewareHandler<AgentApiEnv> {
  return async (c, next) => {
    const caller = service.authenticate(c.req.header('authorization'));
    if (!caller.ok) {
      logger.warn('agent api call refused', { code: caller.code, path: c.req.path });
      return errorResponse(c, AGENT_API_ERROR.unauthorized);
    }
    c.set('agentId', caller.value);
    await next();
    return undefined;
  };
}
