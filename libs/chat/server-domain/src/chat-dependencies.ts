import type { Agent } from '@taube-bot/agents/contracts';
import type { ChatEventPayload, ChatEventType } from '@taube-bot/chat/contracts';
import type {
  ChatMessageRepository,
  ChatSessionRepository,
  NewSessionRequests,
} from '@taube-bot/chat/server-data';
import type { TaubeClient } from '@taube-bot/platform/taube';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import type { QueueService } from '@taube-bot/queue/server-domain';
import type { ContainerEvent, ContainerStatus } from '@taube-bot/runtime/contracts';
import type { AgentId, RequestId, Result } from '@taube-bot/shared/contracts';

/** What a turn needs of the agent's record (spec §9.1). */
export type ChatAgent = Pick<
  Agent,
  'id' | 'backend' | 'model' | 'effort' | 'workingMode' | 'idleMinutes'
>;

/** The container control as the chat uses it: state for pauses, events for turns (§2.1). */
export interface ChatRuntime {
  status(agentId: AgentId): ContainerStatus;
  dispatch(agentId: AgentId, event: ContainerEvent): void;
  /** The last lines of the agent's last setup script (spec §2.2). */
  setupOutput(agentId: AgentId): readonly string[];
}

/** The Taube calls of a main-agent turn and of the restart reconcile (spec §2.4, §10.2). */
export type ChatTaube = Pick<
  TaubeClient,
  | 'dispatchNew'
  | 'dispatchFollowUp'
  | 'watchDeltas'
  | 'waitForSession'
  | 'stopSession'
  | 'listSessions'
>;

/**
 * Sends a chat event over the WebSocket; the hub checks it against `CHAT_EVENTS` and its
 * size, and answers with the event's sequence number or why it dropped the event.
 */
export type ChatPublish = <Type extends ChatEventType>(
  type: Type,
  payload: ChatEventPayload<Type>,
) => Result<number, string>;

import type { ContextService } from './context/service';
export interface ChatPorts {
  readonly context?: ContextService;
  proposalReport?(agent: AgentId): { text: string; delivered(): void } | undefined;

  modeMissing?(backend: ChatAgent['backend']): boolean;
  onAnswer?(
    agentId: AgentId,
    kind: 'finished' | 'routineFinished' | 'loginExpired',
    requestId?: RequestId,
  ): void;
  onSessionDelete?(agentId: AgentId, sessionId: number): boolean;
  subagentHeader?(agent: AgentId, since: string, chatSessionId: number): string | undefined;
  findAgent(agentId: AgentId): ChatAgent | undefined;
  /** The idle time that applies to the agent in minutes; an older message is a pause (E4). */
  idleMinutesOf(agent: ChatAgent): number;
  /** Grok's session mode from the settings (spec §10.2, U5); `undefined` while unset. */
  grokSessionMode(): string | undefined;
  readonly publish: ChatPublish;
  /** `false` while the server runs without a launcher: no container starts (dev mode, E2E). */
  containersAvailable(): boolean;
}

export interface ChatDependencies extends ChatPorts {
  readonly sessions: ChatSessionRepository;
  readonly messages: ChatMessageRepository;
  readonly newSessionRequests: NewSessionRequests;
  readonly queue: QueueService;
  readonly runtime: ChatRuntime;
  readonly taube: ChatTaube;
  readonly clock: Clock;
  readonly logger: Logger;
  /** A fresh request ID for the retry of a turn in a new session. */
  newRequestId(): RequestId;
}
