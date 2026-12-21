import type { Agent } from '@taube-bot/agents/contracts';
import type {
  ChatMessage,
  ChatMessageId,
  ChatPage,
  ChatState,
  SendMode,
  WaitingEntry,
} from '@taube-bot/chat/contracts';
import { err, ok, type AgentId, type RequestId } from '@taube-bot/shared/contracts';
import type { ApiResult, PageRequest } from '../api/chat-api';
import { agent, AGENT_ID, chatState } from './fixtures';

const NO_AGENT = 'agents.not-found';

/**
 * The `ChatApi` the stores need, with the server's rules for pages (newest first, 50 at most,
 * `nextBefore` only while older messages remain). A call listed in `failures` answers with
 * that code once; `hold` keeps a call open until it is released, to make answers arrive late.
 */
export class FakeChatApi {
  agentList: Agent[] = [agent()];
  history: ChatMessage[] = [];
  states = new Map<AgentId, ChatState>([[AGENT_ID, chatState()]]);
  readonly calls: string[] = [];
  readonly failures = new Map<string, string>();
  private readonly holds = new Map<string, Promise<void>>();

  hold(call: string): () => void {
    let release: () => void = () => undefined;
    this.holds.set(
      call,
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    return () => {
      this.holds.delete(call);
      release();
    };
  }

  callsOf(name: string): string[] {
    return this.calls.filter((call) => call.startsWith(name));
  }

  agents(): Promise<ApiResult<Agent[]>> {
    return this.answer('agents', () => this.agentList);
  }

  agent(agentId: AgentId): Promise<ApiResult<Agent>> {
    const found = this.agentList.find(({ id }) => id === agentId);
    return this.answer(`agent ${agentId}`, () => found, NO_AGENT);
  }

  state(agentId: AgentId): Promise<ApiResult<ChatState>> {
    return this.answer(`state ${agentId}`, () => this.states.get(agentId), NO_AGENT);
  }

  page(agentId: AgentId, request: PageRequest = {}): Promise<ApiResult<ChatPage>> {
    const { before = null, limit = 50 } = request;
    return this.answer(`page ${agentId} ${before ?? 'newest'} ${limit}`, () => {
      const older = this.history.filter(
        (message) => message.agentId === agentId && (before === null || message.id < before),
      );
      const messages = older.slice(-limit);
      const nextBefore = older.length > limit ? (messages[0]?.id ?? null) : null;
      return { messages, nextBefore };
    });
  }

  message(agentId: AgentId, id: ChatMessageId): Promise<ApiResult<ChatMessage>> {
    const found = this.history.find((message) => message.id === id);
    return this.answer(`message ${agentId} ${id}`, () => found, 'chat.not-found');
  }

  send(agentId: AgentId, content: string, mode: SendMode): Promise<ApiResult<WaitingEntry>> {
    return this.answer(`send ${agentId} ${mode} ${content}`, () => ({
      requestId: `req-sent-${this.calls.length}` as RequestId,
      kind: 'message' as const,
      content,
      createdAt: '2026-03-01T10:00:00.000Z',
    }));
  }

  discard(agentId: AgentId, requestId: RequestId): Promise<ApiResult<unknown>> {
    return this.answer(`discard ${agentId} ${requestId}`, () => null);
  }

  stop(agentId: AgentId): Promise<ApiResult<unknown>> {
    return this.answer(`stop ${agentId}`, () => null);
  }

  newSession(agentId: AgentId): Promise<ApiResult<unknown>> {
    return this.answer(`newSession ${agentId}`, () => null);
  }

  retryContainer(agentId: AgentId): Promise<ApiResult<unknown>> {
    return this.answer(`retryContainer ${agentId}`, () => null);
  }

  private async answer<Value>(
    call: string,
    value: () => Value | undefined,
    missing = 'chat.failed',
  ): Promise<ApiResult<Value>> {
    this.calls.push(call);
    await this.holds.get(call.split(' ')[0] ?? call);
    const name = call.split(' ')[0] ?? call;
    const failure = this.failures.get(name);
    if (failure !== undefined) {
      this.failures.delete(name);
      return err(failure);
    }
    const found = value();
    return found === undefined ? err(missing) : ok(found);
  }
}
