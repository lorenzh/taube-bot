import type { Subagents } from '@taube-bot/subagents/server-domain';
import { createAgentApiRoutes } from '@taube-bot/agent-api/server-api';
import { createAgentApiService } from '@taube-bot/agent-api/server-domain';
import type { AgentsService } from '@taube-bot/agents/server-domain';
import type { ChatService } from '@taube-bot/chat/server-domain';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import type { QueueService } from '@taube-bot/queue/server-domain';
import type { Hono } from 'hono';
import type { ServerRuntime } from './runtime';
import type { TurnEnds } from './turn-ends';
import type { StartedVault } from './vault';

export interface AgentApiStart {
  subagents?: Subagents['summary'];
  readonly agents: AgentsService;
  readonly chat: Pick<ChatService, 'page'>;
  readonly queue: Pick<QueueService, 'listSent'>;
  readonly runtime: Pick<ServerRuntime, 'verifyToken' | 'status'>;
  readonly vault: Pick<StartedVault, 'service' | 'queries'>;
  readonly turns: Pick<TurnEnds, 'onEnded'>;
  readonly clock: Clock;
  readonly logger: Logger;
}

/**
 * Wires the agent API for `ta` (spec §4, §8.2): the container tokens of the container
 * control, the agents, chat, queue and vault, and the end of a turn that writes the turn's
 * bundled vault calls to the audit. The returned routes mount at `AGENT_API_BASE_PATH` on the
 * agent port.
 */
export function startAgentApi({
  agents,
  subagents,
  chat,
  queue,
  runtime,
  vault,
  turns,
  clock,
  logger,
}: AgentApiStart): Hono {
  const service = createAgentApiService({
    verifyToken: runtime.verifyToken,
    agents,
    chat,
    queue,
    statusOf: runtime.status,
    vault: vault.service?.agent,
    queries: vault.queries,
    // The push domain does not exist yet: a notification is logged, without its text.
    notify: ({ agentId, text }) =>
      logger.info('agent notification not pushed: no push domain', {
        agentId,
        characters: text.length,
      }),
    clock,
    logger,
  });
  turns.onEnded(service.onTurnEnded);
  agents.onDelete(service.onAgentDeleted);
  return createAgentApiRoutes({ service, logger, subagents });
}
