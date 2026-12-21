import { Agent, TAUBE_AGENT_ID } from '@taube-bot/agents/contracts';
import { type ChatContainer, ChatMessage, ChatState } from '@taube-bot/chat/contracts';
import { AgentId, RequestId } from '@taube-bot/shared/contracts';

/** Synthetic data for the specs of this library; never a real chat. */
export const AGENT_ID = AgentId.parse('writer');
export const TAUBE = AgentId.parse(TAUBE_AGENT_ID);
export const OTHER_AGENT_ID = AgentId.parse('coder');

export const STOPPED: ChatContainer = {
  state: 'stopped',
  phase: null,
  cause: null,
  during: null,
  subagents: 0,
};

export function agent(id: AgentId = AGENT_ID, name = 'Writer'): Agent {
  return Agent.parse({
    id,
    name,
    backend: 'codex',
    model: null,
    effort: null,
    workingMode: 'self',
    idleMinutes: null,
    instruction: '',
    setupScript: '',
    setupScriptState: 'ok',
    createdAt: '2026-03-01T10:00:00.000Z',
    updatedAt: '2026-03-01T10:00:00.000Z',
    lastActivityAt: null,
  });
}

/** A message as the server sends it; the schema brands the IDs like the real answer does. */
export function message(id: number, changes: Record<string, unknown> = {}): ChatMessage {
  return ChatMessage.parse({
    id,
    agentId: AGENT_ID,
    chatSessionId: 1,
    role: 'agent',
    kind: 'message',
    requestId: `req-${id}`,
    text: `Synthetic text ${id}`,
    status: 'complete',
    abortReason: null,
    errorCode: null,
    tools: [],
    omittedTools: 0,
    taubeSessionId: null,
    turnNumber: null,
    createdAt: '2026-03-01T10:00:00.000Z',
    ...changes,
  });
}

export function chatState(changes: Record<string, unknown> = {}): ChatState {
  return ChatState.parse({
    agentId: AGENT_ID,
    paused: false,
    chatSessionId: 1,
    runningRequestId: null,
    waiting: [],
    waitingTotal: 0,
    containersAvailable: true,
    container: STOPPED,
    setupOutput: [],
    ...changes,
  });
}

export const request = (id: string): RequestId => RequestId.parse(id);
