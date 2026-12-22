import type { Proposals } from '@taube-bot/agents/server-domain';
import type { PushNotify } from '@taube-bot/push/server-domain';
import { agentNotifications, observedVault } from './push';
import type { Subagents } from '@taube-bot/subagents/server-domain';
import { createAgentApiRoutes } from '@taube-bot/agent-api/server-api';
import { createAgentApiService } from '@taube-bot/agent-api/server-domain';
import type { AgentsService } from '@taube-bot/agents/server-domain';
import type { AuditLog } from '@taube-bot/audit/server-domain';
import type { ChatService } from '@taube-bot/chat/server-domain';
import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import type { QueueService } from '@taube-bot/queue/server-domain';
import { createVaultRunner, type VaultRunner } from '@taube-bot/vault/server-domain';
import type { Hono } from 'hono';
import type { ServerRuntime } from './runtime';
import type { TurnEnds } from './turn-ends';
import type { StartedVault } from './vault';

export interface AgentApiStart {
  memory?: Parameters<typeof createAgentApiRoutes>[0]['memory'];
  live?: Parameters<typeof createAgentApiRoutes>[0]['live'];
  skills?: Parameters<typeof createAgentApiRoutes>[0]['skills'];
  submitProposal: Proposals['submit'];
  routines?: Parameters<typeof createAgentApiRoutes>[0]['routines'];
  readonly notify: PushNotify;
  subagents?: Subagents['summary'];
  readonly agents: AgentsService;
  readonly chat: Pick<ChatService, 'page'>;
  readonly queue: Pick<QueueService, 'listSent'>;
  readonly runtime: Pick<ServerRuntime, 'verifyToken' | 'status' | 'dispatch'>;
  readonly vault: Pick<StartedVault, 'service' | 'queries'>;
  readonly audit: AuditLog;
  /** `undefined` without the launcher secret: `vault run` answers `vault.run-unavailable`. */
  readonly launcher: LauncherClient | undefined;
  readonly turns: Pick<TurnEnds, 'onEnded'>;
  readonly clock: Clock;
  readonly logger: Logger;
}

/**
 * `vault run` (spec §5.3) on the launcher's `exec`; the container control counts the runs,
 * so no idle stop cuts one off (spec §2.1). Without `vault.key` there is none.
 */
function startVaultRunner({
  vault,
  audit,
  launcher,
  runtime,
  clock,
  logger,
}: AgentApiStart): VaultRunner | undefined {
  if (vault.service === undefined) return undefined;
  return createVaultRunner({
    vault: vault.service,
    audit,
    launcher,
    clock,
    logger,
    onRunStarted: (agentId) => runtime.dispatch(agentId, { type: 'vaultRunStarted' }),
    onRunEnded: (agentId) => runtime.dispatch(agentId, { type: 'vaultRunEnded' }),
  });
}

/**
 * Wires the agent API for `ta` (spec §4, §8.2): the container tokens of the container
 * control, the agents, chat, queue and vault, and the end of a turn that writes the turn's
 * bundled vault calls to the audit. The returned routes mount at `AGENT_API_BASE_PATH` on the
 * agent port.
 */
export function startAgentApi(start: AgentApiStart): Hono {
  const { agents, chat, queue, runtime, vault, turns, clock, logger } = start;
  const service = createAgentApiService({
    submitProposal: start.submitProposal,
    verifyToken: runtime.verifyToken,
    agents,
    chat,
    queue,
    statusOf: runtime.status,
    vault: observedVault(vault.service, (id) =>
      agentNotifications(agents, start.notify)(id, 'vault'),
    ),
    vaultRunner: startVaultRunner(start),
    queries: vault.queries,
    notify: (message) => start.notify({ kind: 'notify', ...message }),
    clock,
    logger,
  });
  turns.onEnded(service.onTurnEnded);
  agents.onDelete(service.onAgentDeleted);
  return createAgentApiRoutes({
    service,
    logger,
    subagents: start.subagents,
    memory: start.memory,
    skills: start.skills,
    live: start.live,
    routines: start.routines,
  });
}
