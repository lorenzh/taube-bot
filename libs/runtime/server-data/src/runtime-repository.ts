import type { Database } from '@taube-bot/platform/db';
import type { ContainerStatus, StartId } from '@taube-bot/runtime/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { eq } from 'drizzle-orm';
import { runtimeContainers, type RuntimeContainerRow } from './runtime-containers.schema';

export interface RuntimeRepository {
  find(agentId: AgentId): RuntimeContainerRow | undefined;
  list(): RuntimeContainerRow[];
  /** Creates the agent's row on its first change. */
  saveStatus(agentId: AgentId, status: ContainerStatus, lastActivityAt: string | null): void;
  /** The start that got a container, and that container's Docker ID. */
  saveStart(agentId: AgentId, startId: StartId, containerId: string): void;
  /** Stores the hash of the agent's new token, or `null` to revoke it. */
  saveTokenHash(agentId: AgentId, tokenHash: string | null): void;
  findByTokenHash(tokenHash: string): RuntimeContainerRow | undefined;
  remove(agentId: AgentId): void;
}

export function createRuntimeRepository(db: Database): RuntimeRepository {
  const byAgent = (agentId: AgentId) => eq(runtimeContainers.agentId, agentId);
  return {
    find: (agentId) => db.select().from(runtimeContainers).where(byAgent(agentId)).get(),
    list: () => db.select().from(runtimeContainers).all(),
    saveStatus(agentId, status, lastActivityAt) {
      db.insert(runtimeContainers)
        .values({ agentId, status, lastActivityAt })
        .onConflictDoUpdate({ target: runtimeContainers.agentId, set: { status, lastActivityAt } })
        .run();
    },
    saveStart(agentId, startId, containerId) {
      db.update(runtimeContainers).set({ startId, containerId }).where(byAgent(agentId)).run();
    },
    saveTokenHash(agentId, tokenHash) {
      db.update(runtimeContainers).set({ tokenHash }).where(byAgent(agentId)).run();
    },
    findByTokenHash: (tokenHash) =>
      db.select().from(runtimeContainers).where(eq(runtimeContainers.tokenHash, tokenHash)).get(),
    remove(agentId) {
      db.delete(runtimeContainers).where(byAgent(agentId)).run();
    },
  };
}
