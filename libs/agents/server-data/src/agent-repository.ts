import type { Database } from '@taube-bot/platform/db';
import type { AgentId } from '@taube-bot/shared/contracts';
import { eq } from 'drizzle-orm';
import { agents, type AgentRow } from './agents.schema';
import { deletedAgentIds } from './deleted-agent-ids.schema';

/** Fields a change may write; the ID and the creation time never change. */
export type AgentChanges = Partial<Omit<AgentRow, 'id' | 'createdAt'>>;

export interface AgentRepository {
  list(): AgentRow[];
  find(id: AgentId): AgentRow | undefined;
  insert(row: AgentRow): void;
  update(id: AgentId, changes: AgentChanges): AgentRow | undefined;
  /** Deletes the record and keeps its ID as taken, in one transaction. */
  remove(id: AgentId, deletedAt: string, commit?: () => void): void;
  /** Whether an agent has the ID or had it before its delete (spec §9.1). */
  isIdTaken(id: AgentId): boolean;
}

export function createAgentRepository(db: Database): AgentRepository {
  return {
    list: () => db.select().from(agents).all(),
    find: (id) => db.select().from(agents).where(eq(agents.id, id)).get(),
    insert(row) {
      db.insert(agents).values(row).run();
    },
    update: (id, changes) =>
      db.update(agents).set(changes).where(eq(agents.id, id)).returning().get(),
    remove(id, deletedAt, commit) {
      db.transaction((tx) => {
        tx.delete(agents).where(eq(agents.id, id)).run();
        tx.insert(deletedAgentIds).values({ id, deletedAt }).onConflictDoNothing().run();
        commit?.();
      });
    },
    isIdTaken: (id) =>
      db.select({ id: agents.id }).from(agents).where(eq(agents.id, id)).get() !== undefined ||
      db.select().from(deletedAgentIds).where(eq(deletedAgentIds.id, id)).get() !== undefined,
  };
}
