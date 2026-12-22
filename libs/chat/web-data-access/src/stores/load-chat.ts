import type { Agent } from '@taube-bot/agents/contracts';
import type { ChatPage, ChatState } from '@taube-bot/chat/contracts';
import { err, ok, type RequestId, type AgentId, type Result } from '@taube-bot/shared/contracts';
import type { ChatApi } from '../api/chat-api';

export interface LoadedChat {
  readonly agent: Agent;
  readonly chat: ChatState;
  readonly page: ChatPage;
  readonly followRequest: RequestId | null;
  readonly selectedSessionId: number | null;
}

/** What opening a chat needs: the agent, its state and the newest page of the history. */
export async function loadChat(
  api: ChatApi,
  agentId: AgentId,
  request?: string,
): Promise<Result<LoadedChat, string>> {
  const [agent, chat] = await Promise.all([api.agent(agentId), api.state(agentId)]);
  if (!agent.ok) return err(agent.code);
  if (!chat.ok) return err(chat.code);
  const { id, followRequest } = destination(chat.value, request);
  const page = request
    ? await api.page(agentId, { requestId: request })
    : id === null
      ? ok({ messages: [], nextBefore: null })
      : await api.page(agentId, { chatSessionId: id });
  if (!page.ok) return err(page.code);
  return ok({
    agent: agent.value,
    followRequest,
    chat: chat.value,
    page: page.value,
    selectedSessionId: request ? linkedSession(page.value) : id,
  });
}

function linkedSession(page: ChatPage) {
  return page.messages[0]?.chatSessionId ?? null;
}
function pendingMessage(chat: ChatState) {
  if (chat.runningRequestId !== null) return undefined;
  return chat.waiting.find(
    (entry) => entry.kind === 'message' && entry.chatSessionId !== undefined,
  );
}

function destination(chat: ChatState, request?: string) {
  const pending = request ? undefined : pendingMessage(chat);
  const followRequest = pending?.chatSessionId === null ? pending.requestId : null;
  const id = chat.paused || followRequest ? null : (pending?.chatSessionId ?? chat.chatSessionId);
  return { id, followRequest };
}
