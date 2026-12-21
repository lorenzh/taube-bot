import type { AgentId } from '@taube-bot/shared/contracts';
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { agents } from './agents.schema';

/**
 * Hashes of the setup scripts that last ran with exit 0 in an agent's container (spec §3.4).
 * A hash covers the script, the image ID and the container ID, so a new container runs both
 * scripts again. `null`: the script has not run successfully yet.
 */
export const agentSetupHashes = sqliteTable('agent_setup_hashes', {
  agentId: text('agent_id')
    .$type<AgentId>()
    .primaryKey()
    .references(() => agents.id, { onDelete: 'cascade' }),
  globalHash: text('global_hash'),
  agentHash: text('agent_hash'),
});

export type AgentSetupHashesRow = typeof agentSetupHashes.$inferSelect;
