import type { Agent } from '@taube-bot/agents/contracts';
import type { ChatPage, ChatState } from '@taube-bot/chat/contracts';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import type { ChatApi } from '../api/chat-api';

export interface LoadedChat {
  readonly agent: Agent;
  readonly chat: ChatState;
  readonly page: ChatPage;
}

/** What opening a chat needs: the agent, its state and the newest page of the history. */
export async function loadChat(
  api: ChatApi,
  agentId: AgentId,
): Promise<Result<LoadedChat, string>> {
  const [agent, chat, page] = await Promise.all([
    api.agent(agentId),
    api.state(agentId),
    api.page(agentId),
  ]);
  if (!agent.ok) return err(agent.code);
  if (!chat.ok) return err(chat.code);
  if (!page.ok) return err(page.code);
  return ok({ agent: agent.value, chat: chat.value, page: page.value });
}
