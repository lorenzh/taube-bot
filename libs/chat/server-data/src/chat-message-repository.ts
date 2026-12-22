import type { ChatRole } from '@taube-bot/chat/contracts';
import type { Database } from '@taube-bot/platform/db';
import type { AgentId, RequestId } from '@taube-bot/shared/contracts';
import { and, desc, eq, lt } from 'drizzle-orm';
import { chatMessages, type ChatMessageRow, type NewChatMessageRow } from './chat-messages.schema';

export interface PageRequest {
  readonly agentId: AgentId;
  /** Only messages with a smaller ID; the newest page without it. */
  readonly chatSessionId?: number | undefined;
  readonly before?: number | undefined;
  readonly limit: number;
}

export interface ChatMessageRepository {
  /**
   * Stores the message once: `undefined` when the queue entry already has a message of the
   * role, or the Taube session already has an answer with the turn number (spec §9.4).
   */
  insert(message: NewChatMessageRow): ChatMessageRow | undefined;
  find(agentId: AgentId, id: number): ChatMessageRow | undefined;
  findOfRequest(requestId: RequestId, role: ChatRole): ChatMessageRow | undefined;
  /** The agent's messages before `before`, newest first. */
  newestFirst(page: PageRequest): ChatMessageRow[];
}

export function createChatMessageRepository(db: Database): ChatMessageRepository {
  return {
    insert: (message) =>
      db.insert(chatMessages).values(message).onConflictDoNothing().returning().get(),
    find: (agentId, id) =>
      db
        .select()
        .from(chatMessages)
        .where(and(eq(chatMessages.agentId, agentId), eq(chatMessages.id, id)))
        .get(),
    findOfRequest: (requestId, role) =>
      db
        .select()
        .from(chatMessages)
        .where(and(eq(chatMessages.requestId, requestId), eq(chatMessages.role, role)))
        .get(),
    newestFirst: ({ agentId, before, limit, chatSessionId }) =>
      db
        .select()
        .from(chatMessages)
        .where(
          and(
            eq(chatMessages.agentId, agentId),
            chatSessionId === undefined ? undefined : eq(chatMessages.chatSessionId, chatSessionId),
            before === undefined ? undefined : lt(chatMessages.id, before),
          ),
        )
        .orderBy(desc(chatMessages.id))
        .limit(limit)
        .all(),
  };
}
