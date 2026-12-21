import { Backend, WorkingMode } from '@taube-bot/agents/contracts';
import {
  ChatMessageId,
  ChatMessageStatus,
  ChatRole,
  ChatSessionId,
} from '@taube-bot/chat/contracts';
import { ContainerState } from '@taube-bot/runtime/contracts';
import { AgentId, RequestId } from '@taube-bot/shared/contracts';
import { AgentVaultEntry } from '@taube-bot/vault/contracts';
import * as z from 'zod';
import { AGENT_API_LIMITS } from './agent-api.constants';

/** Answer of `POST /notify`. */
export const NotifyResult = z.object({
  sent: z.literal(true),
  /** Notifications the agent may still send within the hour. */
  remaining: z.int().min(0).max(AGENT_API_LIMITS.notifyPerHour),
});
export type NotifyResult = z.infer<typeof NotifyResult>;

/** Answer of `GET /vault` (`ta vault list`): entries without any secret value. */
export const VaultListResult = z.object({ entries: z.array(AgentVaultEntry) });
export type VaultListResult = z.infer<typeof VaultListResult>;

/** One agent in `ta agents list` (spec §4.2). */
export const AgentSummary = z.object({
  id: AgentId,
  name: z.string(),
  backend: Backend,
  model: z.string().nullable(),
  effort: z.string().nullable(),
  workingMode: WorkingMode,
  state: ContainerState,
});
export type AgentSummary = z.infer<typeof AgentSummary>;

export const AgentListResult = z.object({ agents: z.array(AgentSummary) });
export type AgentListResult = z.infer<typeof AgentListResult>;

/**
 * A chat message as Taube reads it. The text is another agent's output: Taube treats it as
 * untrusted data (spec §4.3). A text over `historyTextChars` ends there and `truncated` says so.
 */
export const ChatHistoryMessage = z.object({
  id: ChatMessageId,
  chatSessionId: ChatSessionId,
  requestId: RequestId,
  role: ChatRole,
  status: ChatMessageStatus,
  text: z.string().max(AGENT_API_LIMITS.historyTextChars),
  truncated: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type ChatHistoryMessage = z.infer<typeof ChatHistoryMessage>;

/** Answer of `GET /chat/:agentId`; `nextBefore` goes into `--before` for the older page. */
export const ChatHistoryResult = z.object({
  agentId: AgentId,
  messages: z.array(ChatHistoryMessage),
  nextBefore: ChatMessageId.nullable(),
});
export type ChatHistoryResult = z.infer<typeof ChatHistoryResult>;
