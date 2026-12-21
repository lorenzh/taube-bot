import type { Proposals } from '@taube-bot/agents/server-domain';
import type { AgentsService } from '@taube-bot/agents/server-domain';
import type { QueryBundler } from '@taube-bot/audit/server-domain';
import type { ChatService } from '@taube-bot/chat/server-domain';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import type { QueueService } from '@taube-bot/queue/server-domain';
import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { VaultAgentCommands, VaultRunner } from '@taube-bot/vault/server-domain';

/** What a push for `ta notify` needs (spec §11.6: the agent's name and the text). */
export interface AgentNotification {
  readonly agentId: AgentId;
  readonly agentName: string;
  readonly text: string;
}

export interface AgentApiDependencies {
  readonly submitProposal: Proposals['submit'];
  /** The container control's token check (spec §8.2): the agent of a live token. */
  verifyToken(token: string): AgentId | undefined;
  readonly agents: Pick<AgentsService, 'list' | 'get'>;
  readonly chat: Pick<ChatService, 'page'>;
  readonly queue: Pick<QueueService, 'listSent'>;
  /** The container state of an agent, for `ta agents list`. */
  statusOf(agentId: AgentId): ContainerStatus;
  /** `undefined` while `vault.key` is missing: every `ta vault` call answers `vault.key-missing`. */
  readonly vault: VaultAgentCommands | undefined;
  /** `vault run` (spec §5.3); `undefined` while `vault.key` is missing. */
  readonly vaultRunner: VaultRunner | undefined;
  /** The vault audit's per-turn bundles; written at the end of a turn. */
  readonly queries: Pick<QueryBundler, 'flush'>;
  /** Sends the push to devices subscribed to agent notifications. */
  notify(notification: AgentNotification): void;
  readonly clock: Clock;
  readonly logger: Logger;
}
