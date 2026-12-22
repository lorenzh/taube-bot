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
): Promise<Result<LoadedChat, string>> {
  const [agent, chat] = await Promise.all([api.agent(agentId), api.state(agentId)]);
  if (!agent.ok) return err(agent.code);
  if (!chat.ok) return err(chat.code);
  const { id, followRequest } = destination(chat.value);
  const page = await api.page(agentId);
  if (!page.ok) return err(page.code);
  return ok({
    agent: agent.value,
    followRequest,
    chat: chat.value,
    page: page.value,
    selectedSessionId: id,
  });
}

function pendingMessage(chat: ChatState) {
  if (chat.runningRequestId !== null) return undefined;
  return chat.waiting.find(
    (entry) => entry.kind === 'message' && entry.chatSessionId !== undefined,
  );
}

function destination(chat: ChatState) {
  const pending = pendingMessage(chat);
  const followRequest = pending?.chatSessionId === null ? pending.requestId : null;
  const id = chat.paused || followRequest ? null : (pending?.chatSessionId ?? chat.chatSessionId);
  return { id, followRequest };
}
