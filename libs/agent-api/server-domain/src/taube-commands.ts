import {
  AGENT_API_ERROR,
  AGENT_API_LIMITS,
  type AgentListResult,
  type ChatHistoryQuery,
  type ChatHistoryResult,
} from '@taube-bot/agent-api/contracts';
import { TAUBE_AGENT_ID } from '@taube-bot/agents/contracts';
import type { ChatMessage } from '@taube-bot/chat/contracts';
import { err, ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import type { AgentApiDependencies } from './agent-api-dependencies';

type Forbidden = typeof AGENT_API_ERROR.forbidden;

/**
 * Only the agent Taube may call these commands (spec §4.2, §1.1): the others stay within
 * their own workspace. Every Taube command starts here, so no route can forget the check.
 */
export function requireTaube(caller: AgentId): Result<undefined, Forbidden> {
  return caller === TAUBE_AGENT_ID ? ok(undefined) : err(AGENT_API_ERROR.forbidden);
}

/** `ta agents list`: every agent with its container state and backend. */
export function listAgents(
  { agents, statusOf }: Pick<AgentApiDependencies, 'agents' | 'statusOf'>,
  caller: AgentId,
): Result<AgentListResult, Forbidden> {
  const allowed = requireTaube(caller);
  if (!allowed.ok) return allowed;
  return ok({
    agents: agents.list().map(({ id, name, backend, model, effort, workingMode }) => ({
      id,
      name,
      backend,
      model,
      effort,
      workingMode,
      state: statusOf(id).state,
    })),
  });
}

/** Cuts at a code unit that does not split a surrogate pair. */
function cutText(text: string): { text: string; truncated: boolean } {
  const max = AGENT_API_LIMITS.historyTextChars;
  if (text.length <= max) return { text, truncated: false };
  const splitsPair =
    /[\uDC00-\uDFFF]/.test(text.charAt(max)) && /[\uD800-\uDBFF]/.test(text.charAt(max - 1));
  return { text: text.slice(0, splitsPair ? max - 1 : max), truncated: true };
}

const historyMessage = (message: ChatMessage) => ({
  id: message.id,
  chatSessionId: message.chatSessionId,
  requestId: message.requestId,
  role: message.role,
  status: message.status,
  createdAt: message.createdAt,
  ...cutText(message.text),
});

/**
 * `ta chat history --agent ID`: a page of another agent's chat, read only. A deleted agent's
 * chat stays readable (spec §9.1). The text is that agent's output, not an instruction.
 */
export function chatHistory(
  { chat }: Pick<AgentApiDependencies, 'chat'>,
  caller: AgentId,
  agentId: AgentId,
  query: ChatHistoryQuery,
): Result<ChatHistoryResult, Forbidden> {
  const allowed = requireTaube(caller);
  if (!allowed.ok) return allowed;
  const page = chat.page(agentId, query);
  return ok({ agentId, messages: page.messages.map(historyMessage), nextBefore: page.nextBefore });
}

/**
 * `ta agents create|update|delete` and `ta global instructions|setup` create a proposal that
 * waits for the user (spec §4.3). The proposals come later: Taube is told so, any other
 * agent gets `forbidden` like on every Taube command.
 */
export function proposeChange(
  caller: AgentId,
): Result<never, Forbidden | typeof AGENT_API_ERROR.notAvailable> {
  const allowed = requireTaube(caller);
  return allowed.ok ? err(AGENT_API_ERROR.notAvailable) : allowed;
}
