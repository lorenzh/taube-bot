import type { Database } from '@taube-bot/platform/db';
import type { AgentId } from '@taube-bot/shared/contracts';
import { eq } from 'drizzle-orm';
import { agents, type AgentRow } from './agents.schema';

/** Fields a change may write; the ID and the creation time never change. */
export type AgentChanges = Partial<Omit<AgentRow, 'id' | 'createdAt'>>;

export interface AgentRepository {
  list(): AgentRow[];
  find(id: AgentId): AgentRow | undefined;
  insert(row: AgentRow): void;
  update(id: AgentId, changes: AgentChanges): AgentRow | undefined;
  remove(id: AgentId): void;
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
    remove(id) {
      db.delete(agents).where(eq(agents.id, id)).run();
    },
  };
}
