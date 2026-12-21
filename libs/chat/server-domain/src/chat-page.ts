import type { ChatPage, ChatPageQuery } from '@taube-bot/chat/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { ChatDependencies } from './chat-dependencies';
import { toChatMessage } from './to-chat-message';

/** A page of the endless chat, oldest first; one row more tells whether older ones exist. */
export function chatPage(
  deps: ChatDependencies,
  agentId: AgentId,
  { before, limit }: ChatPageQuery,
): ChatPage {
  const rows = deps.messages.newestFirst({ agentId, before, limit: limit + 1 });
  const page = rows.slice(0, limit).reverse().map(toChatMessage);
  const oldest = page[0];
  return {
    messages: page,
    nextBefore: rows.length > limit && oldest !== undefined ? oldest.id : null,
  };
}
