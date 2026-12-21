import type { ContainerStatus, StartId } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * The container of each agent as the container control keeps it (spec §2.1, §2.4, §8.2).
 * The agent is referred to by its ID only: no foreign key between domains. Times are UTC
 * ISO strings.
 */
export const runtimeContainers = sqliteTable('runtime_containers', {
  agentId: text('agent_id').$type<AgentId>().primaryKey(),
  /** The state machine's status; the restart (spec §2.4) restores it. */
  status: text('status', { mode: 'json' }).$type<ContainerStatus>().notNull(),
  /** Last activity (spec §2.1); idle time is now minus this. */
  lastActivityAt: text('last_activity_at'),
  /**
   * The start that last got a container, kept after the container stops, so a restart never
   * hands out the ID of a container that still runs and can tell its `die` apart.
   */
  startId: integer('start_id').$type<StartId>(),
  /** Docker's ID of that container (spec §3.4: part of the setup hash). */
  containerId: text('container_id'),
  /** SHA-256 of the container's token (spec §8.2); `null` once it is revoked. */
  tokenHash: text('token_hash').unique(),
});

export type RuntimeContainerRow = typeof runtimeContainers.$inferSelect;
