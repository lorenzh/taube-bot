import type { Database } from '@taube-bot/platform/db';
import type { QueueKind, QueueStatus } from '@taube-bot/queue/contracts';
import type { AgentId, RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { and, asc, count, eq, gt } from 'drizzle-orm';
import { queue, type NewQueueRow, type QueueRow } from './queue.schema';

/** Fields a change may write; ID, agent, kind and creation time never change. */
export type QueueChanges = Partial<
  Pick<QueueRow, 'status' | 'content' | 'taubeSessionId' | 'updatedAt'>
>;

export interface QueueRepository {
  insert(row: NewQueueRow): QueueRow;
  findByRequestId(requestId: RequestId): QueueRow | undefined;
  findByTaubeSessionId(taubeSessionId: TaubeSessionId): QueueRow | undefined;
  /** The agent's entries with the status, in the order they fall due; the first `limit`. */
  listOfAgent(agentId: AgentId, status: QueueStatus, limit?: number): QueueRow[];
  /** Number of the agent's entries with the status. */
  countOfAgent(agentId: AgentId, status: QueueStatus): number;
  /** Entries with the status of all agents, in the order they fall due. */
  listByStatus(status: QueueStatus): QueueRow[];
  /** Changes the entry only while it still has the status `from`; `undefined` otherwise. */
  update(requestId: RequestId, from: QueueStatus, changes: QueueChanges): QueueRow | undefined;
  /** Number of the agent's entries of the kind created after `since` (UTC ISO string). */
  countCreatedAfter(agentId: AgentId, kind: QueueKind, since: string): number;
  /** Deletes every entry of the agent. */
  removeAgent(agentId: AgentId): void;
}

const dueOrder = [asc(queue.dueAt), asc(queue.seq)];

function countCreatedAfter(db: Database, agentId: AgentId, kind: QueueKind, since: string) {
  const row = db
    .select({ entries: count() })
    .from(queue)
    .where(and(eq(queue.agentId, agentId), eq(queue.kind, kind), gt(queue.createdAt, since)))
    .get();
  return row?.entries ?? 0;
}

function listOfAgent(db: Database, agentId: AgentId, status: QueueStatus, limit?: number) {
  const query = db
    .select()
    .from(queue)
    .where(and(eq(queue.agentId, agentId), eq(queue.status, status)))
    .orderBy(...dueOrder);
  return (limit === undefined ? query : query.limit(limit)).all();
}

function countOfAgent(db: Database, agentId: AgentId, status: QueueStatus) {
  const row = db
    .select({ entries: count() })
    .from(queue)
    .where(and(eq(queue.agentId, agentId), eq(queue.status, status)))
    .get();
  return row?.entries ?? 0;
}

export function createQueueRepository(db: Database): QueueRepository {
  return {
    insert: (row) => db.insert(queue).values(row).returning().get(),
    findByRequestId: (requestId) =>
      db.select().from(queue).where(eq(queue.requestId, requestId)).get(),
    findByTaubeSessionId: (taubeSessionId) =>
      db.select().from(queue).where(eq(queue.taubeSessionId, taubeSessionId)).get(),
    listOfAgent: (agentId, status, limit) => listOfAgent(db, agentId, status, limit),
    countOfAgent: (agentId, status) => countOfAgent(db, agentId, status),
    listByStatus: (status) =>
      db
        .select()
        .from(queue)
        .where(eq(queue.status, status))
        .orderBy(...dueOrder)
        .all(),
    update: (requestId, from, changes) =>
      db
        .update(queue)
        .set(changes)
        .where(and(eq(queue.requestId, requestId), eq(queue.status, from)))
        .returning()
        .get(),
    countCreatedAfter: (agentId, kind, since) => countCreatedAfter(db, agentId, kind, since),
    removeAgent(agentId) {
      db.delete(queue).where(eq(queue.agentId, agentId)).run();
    },
  };
}
