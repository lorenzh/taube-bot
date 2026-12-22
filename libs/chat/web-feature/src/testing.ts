import { SubagentApi } from '@taube-bot/chat/web-data-access';
import { of } from 'rxjs';
// Helpers of the specs in this library; not exported from the index.
import type { EnvironmentProviders, Provider } from '@angular/core';
import { provideRouter } from '@angular/router';
import { Agent } from '@taube-bot/agents/contracts';
import { ChatMessage, ChatState } from '@taube-bot/chat/contracts';
import { ChatApi, ChatRealtime, type ChatStreamItem } from '@taube-bot/chat/web-data-access';
import { ok, type AgentId, type Result } from '@taube-bot/shared/contracts';
import { provideI18n } from '@taube-bot/shared/i18n';
import { Subject } from 'rxjs';

export const STOPPED = {
  state: 'stopped',
  phase: null,
  cause: null,
  during: null,
  subagents: 0,
};

export function agent(id = 'writer', name = 'Writer'): Agent {
  return Agent.parse({
    id,
    name,
    backend: 'claude',
    model: null,
    effort: null,
    workingMode: 'orchestrator',
    idleMinutes: null,
    instruction: '',
    setupScript: '',
    setupScriptState: 'ok',
    createdAt: '2026-03-01T10:00:00.000Z',
    updatedAt: '2026-03-01T10:00:00.000Z',
    lastActivityAt: null,
  });
}

export function message(id: number, changes: Record<string, unknown> = {}): ChatMessage {
  return ChatMessage.parse({
    id,
    agentId: 'writer',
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
    agentId: 'writer',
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

/** What the fake API answers; a spec changes it before it renders a page. */
export interface FakeServer {
  agents: Agent[];
  history: ChatMessage[];
  state: ChatState;
  /** Answers by call name instead of the ones above, e.g. `{ send: err('chat.dispatch-failed') }`. */
  answers: Record<string, Result<unknown, string>>;
  readonly calls: string[];
}

export function fakeServer(): FakeServer {
  return {
    agents: [agent()],
    history: [],
    state: chatState(),
    answers: {},
    calls: [],
  };
}

/** A `ChatApi` that answers from the fake server and notes every call as `name args`. */
function fakeApi(server: FakeServer) {
  const answer = <Value>(name: string, args: unknown[], value: () => Value) => {
    server.calls.push([name, ...args.map(String)].join(' '));
    return Promise.resolve((server.answers[name] ?? ok(value())) as Result<Value, string>);
  };
  return {
    agents: () => answer('agents', [], () => server.agents),
    agent: (id: AgentId) => answer('agent', [id], () => server.agents.find((a) => a.id === id)),
    state: (id: AgentId) => answer('state', [id], () => server.state),
    page: (id: AgentId) =>
      answer('page', [id], () => ({
        messages: server.history.filter((item) => item.agentId === id).slice(-50),
        nextBefore: null,
      })),
    message: (id: AgentId, messageId: number) => answer('message', [id, messageId], () => null),
    send: (id: AgentId, content: string, mode: string) =>
      answer('send', [id, mode, content], () => ({
        requestId: 'req-new',
        kind: 'message',
        content,
        createdAt: '2026-03-01T10:00:00.000Z',
      })),
    discard: (id: AgentId, requestId: string) => answer('discard', [id, requestId], () => null),
    stop: (id: AgentId) => answer('stop', [id], () => null),
    sessions: (id: AgentId, offset: number) =>
      answer('sessions', [id, offset], () => ({ sessions: [], nextOffset: null })),
    deleteSession: (id: AgentId, sessionId: number) =>
      answer('deleteSession', [id, sessionId], () => null),
    renameSession: (id: AgentId, sessionId: number, title: string) =>
      answer('renameSession', [id, sessionId, title], () => null),
    newSession: (id: AgentId) => answer('newSession', [id], () => null),
    retryContainer: (id: AgentId) => answer('retryContainer', [id], () => null),
  };
}

/** Providers of a page spec: the texts, the router, a fake API and a realtime stream the spec drives. */
export function pageProviders(server: FakeServer) {
  const stream = new Subject<ChatStreamItem>();
  const providers: (Provider | EnvironmentProviders)[] = [
    provideI18n(),
    provideRouter([]),
    { provide: SubagentApi, useValue: { list: () => of([]) } },
    { provide: ChatApi, useValue: fakeApi(server) },
    { provide: ChatRealtime, useValue: { events$: stream.asObservable() } },
  ];
  /** Pushes an event as `ChatRealtime` would hand it on. */
  const push = (type: string, payload: unknown) =>
    stream.next({ kind: 'event', event: { seq: 1, type, payload } } as unknown as ChatStreamItem);
  return { providers, push, resync: () => stream.next({ kind: 'resync' }) };
}

/** Elements of a rendered page by their `data-testid`. */
export function byTestId(root: HTMLElement, id: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
}
