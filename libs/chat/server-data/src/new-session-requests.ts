import type { Database } from '@taube-bot/platform/db';
import type { AgentId, RequestId } from '@taube-bot/shared/contracts';
import { eq } from 'drizzle-orm';
import { chatNewSessionRequests } from './new-session-requests.schema';

/** A queued choice. Null creates a fresh session. An id resumes that session. */
export interface NewSessionRequests {
  add(
    requestId: RequestId,
    agentId: AgentId,
    createdAt: string,
    chatSessionId?: number | null,
  ): void;
  markPrivate(requestId: RequestId): void;
  isPrivate(requestId: RequestId): boolean;
  transaction<T>(fn: () => T): T;
  target(requestId: RequestId): number | null | undefined;
  remove(requestId: RequestId): void;
  removeOfAgent(agentId: AgentId): void;
}

export function createNewSessionRequests(db: Database): NewSessionRequests {
  const table = chatNewSessionRequests;
  return {
    markPrivate(requestId) {
      db.update(table).set({ withoutMemory: true }).where(eq(table.requestId, requestId)).run();
    },
    isPrivate: (requestId) =>
      db.select().from(table).where(eq(table.requestId, requestId)).get()?.withoutMemory ?? false,
    transaction: (fn) => db.transaction(fn),
    target: (requestId) =>
      db.select().from(table).where(eq(table.requestId, requestId)).get()?.chatSessionId,
    add(requestId, agentId, createdAt, chatSessionId = null) {
      db.insert(table).values({ requestId, agentId, createdAt, chatSessionId }).run();
    },
    remove(requestId) {
      db.delete(table).where(eq(table.requestId, requestId)).run();
    },
    removeOfAgent(agentId) {
      db.delete(table).where(eq(table.agentId, agentId)).run();
    },
  };
}
