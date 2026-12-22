import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  Agent,
  SubagentTarget,
  type CreateAgentInput,
  type UpdateAgentInput,
} from '@taube-bot/agents/contracts';
import {
  CHAT_PAGE_SIZE,
  ChatMessage,
  ChatPage,
  ChatSessionPage,
  type ChatSessionId,
  type SendMessageInput,
  ChatState,
  WaitingEntry,
  type ChatMessageId,
  type SendMode,
} from '@taube-bot/chat/contracts';
import {
  err,
  ok,
  parseInput,
  type AgentId,
  type RequestId,
  type Result,
} from '@taube-bot/shared/contracts';
import { firstValueFrom, type Observable } from 'rxjs';
import * as z from 'zod';
import { CHAT_CLIENT_ERROR } from '../chat-client-error.constants';
import { failureCode } from './api-failure';
import { AGENTS_API, CHAT_API } from './chat-api.constants';

const AGENT_REQUEST_TIMEOUT_MS = 15_000;

/** An answer of the server: the value, or the error code the app translates. */
export type ApiResult<Value> = Result<Value, string>;

export interface PageRequest {
  /** Loads the page before this message; without it, the newest page. */
  readonly before?: ChatMessageId | null;
  readonly limit?: number;
  readonly chatSessionId?: ChatSessionId;
  readonly requestId?: string;
}

/**
 * The browser's side of `/api/chat` and the agent records (spec §9.1, §11.1). Answers are
 * checked against the schemas of the contracts. Only stores call it.
 */
@Injectable({ providedIn: 'root' })
export class ChatApi {
  private readonly http = inject(HttpClient);

  agents(): Promise<ApiResult<Agent[]>> {
    return this.read(this.http.get(AGENTS_API), z.array(Agent));
  }

  agent(agentId: AgentId): Promise<ApiResult<Agent>> {
    return this.read(
      this.http.get(`${AGENTS_API}/${agentId}`, { timeout: AGENT_REQUEST_TIMEOUT_MS }),
      Agent,
    );
  }

  targets() {
    return this.read(
      this.http.get('/api/logins/targets', { timeout: AGENT_REQUEST_TIMEOUT_MS }),
      SubagentTarget.array(),
    );
  }

  createAgent(input: CreateAgentInput) {
    return this.read(
      this.http.post(AGENTS_API, input, { timeout: AGENT_REQUEST_TIMEOUT_MS }),
      Agent,
    );
  }

  updateAgent(agentId: AgentId, changes: UpdateAgentInput) {
    return this.read(
      this.http.patch(`${AGENTS_API}/${agentId}`, changes, { timeout: AGENT_REQUEST_TIMEOUT_MS }),
      Agent,
    );
  }

  state(agentId: AgentId): Promise<ApiResult<ChatState>> {
    return this.read(this.http.get(`${CHAT_API}/${agentId}`), ChatState);
  }

  page(agentId: AgentId, { before = null, limit = CHAT_PAGE_SIZE, ...filter }: PageRequest = {}) {
    const params = before === null ? { limit, ...filter } : { limit, before, ...filter };
    return this.read(
      this.http.get(`${CHAT_API}/${agentId}/messages`, {
        params,
        timeout: AGENT_REQUEST_TIMEOUT_MS,
      }),
      ChatPage,
    );
  }

  message(agentId: AgentId, id: ChatMessageId): Promise<ApiResult<ChatMessage>> {
    return this.read(this.http.get(`${CHAT_API}/${agentId}/messages/${id}`), ChatMessage);
  }

  send(
    agentId: AgentId,
    content: string,
    mode: SendMode,
    options: Omit<SendMessageInput, 'mode' | 'content'> = {},
  ): Promise<ApiResult<WaitingEntry>> {
    const body = { content, mode, ...options };
    return this.read(this.http.post(`${CHAT_API}/${agentId}/messages`, body), WaitingEntry);
  }

  sessions(agentId: AgentId, offset: number) {
    return this.read(
      this.http.get(`${CHAT_API}/${agentId}/sessions`, {
        params: { offset },
        timeout: AGENT_REQUEST_TIMEOUT_MS,
      }),
      ChatSessionPage,
    );
  }
  renameSession(agentId: AgentId, id: ChatSessionId, title: string) {
    return this.read(
      this.http.patch(
        `${CHAT_API}/${agentId}/sessions/${id}`,
        { title },
        { timeout: AGENT_REQUEST_TIMEOUT_MS },
      ),
      z.unknown(),
    );
  }
  deleteSession(agentId: AgentId, id: ChatSessionId, keepMemories = false) {
    return this.read(
      this.http.delete(`${CHAT_API}/${agentId}/sessions/${id}`, {
        params: keepMemories ? { keepMemories: true } : {},
        timeout: AGENT_REQUEST_TIMEOUT_MS,
      }),
      z.unknown(),
    );
  }
  discard(agentId: AgentId, requestId: RequestId): Promise<ApiResult<unknown>> {
    const url = `${CHAT_API}/${agentId}/waiting/${encodeURIComponent(requestId)}`;
    return this.read(this.http.delete(url), z.unknown());
  }

  stop(agentId: AgentId): Promise<ApiResult<unknown>> {
    return this.read(this.http.post(`${CHAT_API}/${agentId}/stop`, null), z.unknown());
  }

  /** "Neue Session": the next message starts a new session (spec §9.4). */
  newSession(agentId: AgentId): Promise<ApiResult<unknown>> {
    return this.read(this.http.post(`${CHAT_API}/${agentId}/sessions`, null), z.unknown());
  }

  /** "Erneut versuchen" at a container in `error` (spec §2.1). */
  retryContainer(agentId: AgentId): Promise<ApiResult<unknown>> {
    return this.read(this.http.post(`${CHAT_API}/${agentId}/retry`, null), z.unknown());
  }

  /** Runs a request and checks its answer; a failure becomes an error code, never a throw. */
  private async read<Schema extends z.ZodType>(
    call: Observable<unknown>,
    schema: Schema,
  ): Promise<ApiResult<z.output<Schema>>> {
    let body: unknown;
    try {
      body = await firstValueFrom(call);
    } catch (error) {
      return err(failureCode(error));
    }
    const parsed = parseInput(schema, body);
    return parsed.ok ? ok(parsed.value) : err(CHAT_CLIENT_ERROR.failed);
  }
}
