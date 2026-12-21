import { TAUBE_AGENT_ID, type Agent } from '@taube-bot/agents/contracts';
import type { ChatMessage, ChatState } from '@taube-bot/chat/contracts';
import { err, ok, type Result } from '@taube-bot/shared/contracts';
import type { ChatApi } from '../api/chat-api';

/** One line of the agent list (spec §11.1): the agent, its chat state and its last message. */
export interface AgentRow {
  readonly id: Agent['id'];
  readonly agent: Agent;
  /** `null` while unknown, e.g. when its state could not be read. */
  readonly chat: ChatState | null;
  readonly last: ChatMessage | null;
}

/** Taube first (spec §9.1), then the agent with the newest message. */
export function compareRows(a: AgentRow, b: AgentRow): number {
  if (a.id === TAUBE_AGENT_ID || b.id === TAUBE_AGENT_ID) return a.id === TAUBE_AGENT_ID ? -1 : 1;
  const [timeA, timeB] = [a.last?.createdAt ?? '', b.last?.createdAt ?? ''];
  return timeA === timeB ? a.agent.name.localeCompare(b.agent.name) : timeB.localeCompare(timeA);
}

async function rowOf(api: ChatApi, agent: Agent): Promise<AgentRow> {
  const [chat, page] = await Promise.all([api.state(agent.id), api.page(agent.id, { limit: 1 })]);
  const last = page.ok ? (page.value.messages.at(-1) ?? null) : null;
  return { id: agent.id, agent, chat: chat.ok ? chat.value : null, last };
}

/** Every agent with its state and last message; one that cannot be read stays without them. */
export async function loadRows(api: ChatApi): Promise<Result<AgentRow[], string>> {
  const agents = await api.agents();
  if (!agents.ok) return err(agents.code);
  return ok(await Promise.all(agents.value.map((agent) => rowOf(api, agent))));
}
