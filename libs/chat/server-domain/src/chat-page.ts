import type { ChatPage, ChatPageQuery } from '@taube-bot/chat/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { ChatDependencies } from './chat-dependencies';
import { timelineMessages } from './to-chat-message';

/** A page of the endless chat, oldest first; one row more tells whether older ones exist. */
export function chatPage(
  deps: ChatDependencies,
  agentId: AgentId,
  { before, limit, chatSessionId, requestId }: ChatPageQuery,
): ChatPage {
  if (requestId !== undefined) {
    const source =
      deps.messages.findOfRequest(requestId, 'agent') ??
      deps.messages.findOfRequest(requestId, 'user');
    if (
      source?.agentId !== agentId ||
      (chatSessionId !== undefined && chatSessionId !== source.chatSessionId)
    )
      return { messages: [], nextBefore: null };
    chatSessionId = source.chatSessionId;
  }
  const rows = deps.messages.newestFirst({ agentId, before, chatSessionId, limit: limit + 1 });
  const page = timelineMessages(deps, rows.slice(0, limit).reverse());
  const oldest = page[0];
  return {
    ...eligibility(deps, agentId, chatSessionId),
    messages: page,
    nextBefore: rows.length > limit && oldest !== undefined ? oldest.id : null,
  };
}

function eligibility(deps: ChatDependencies, agentId: AgentId, chatSessionId: number | undefined) {
  if (chatSessionId === undefined) return {};
  const session = deps.sessions.session(agentId, chatSessionId);
  if (!session) return {};
  return {
    canResume:
      session.routineRequestId === null && session.backend === deps.findAgent(agentId)?.backend,
  };
}
