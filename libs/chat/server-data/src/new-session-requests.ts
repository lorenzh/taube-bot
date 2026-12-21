import type { Database } from '@taube-bot/platform/db';
import type { AgentId, RequestId } from '@taube-bot/shared/contracts';
import { eq } from 'drizzle-orm';
import { chatNewSessionRequests } from './new-session-requests.schema';

/** The queue entries whose turn starts a new session ("Neu beginnen", spec §9.4). */
export interface NewSessionRequests {
  add(requestId: RequestId, agentId: AgentId, createdAt: string): void;
  /** Whether the entry asked for a new session; the mark is used up. */
  take(requestId: RequestId): boolean;
  remove(requestId: RequestId): void;
  removeOfAgent(agentId: AgentId): void;
}

export function createNewSessionRequests(db: Database): NewSessionRequests {
  const table = chatNewSessionRequests;
  return {
    add(requestId, agentId, createdAt) {
      db.insert(table).values({ requestId, agentId, createdAt }).onConflictDoNothing().run();
    },
    take: (requestId) =>
      db.delete(table).where(eq(table.requestId, requestId)).returning().all().length > 0,
    remove(requestId) {
      db.delete(table).where(eq(table.requestId, requestId)).run();
    },
    removeOfAgent(agentId) {
      db.delete(table).where(eq(table.agentId, agentId)).run();
    },
  };
}
