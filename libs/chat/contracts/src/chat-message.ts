import { QueueKind } from '@taube-bot/queue/contracts';
import { TurnAbortReason } from '@taube-bot/runtime/contracts';
import { AgentId, RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { CHAT_MESSAGE_STATUSES, CHAT_PAGE_SIZE, CHAT_ROLES, SEND_MODES } from './chat.constants';

export const ChatRole = z.enum(CHAT_ROLES);
export type ChatRole = z.infer<typeof ChatRole>;

export const ChatMessageStatus = z.enum(CHAT_MESSAGE_STATUSES);
export type ChatMessageStatus = z.infer<typeof ChatMessageStatus>;

export const SendMode = z.enum(SEND_MODES);
export type SendMode = z.infer<typeof SendMode>;

/** ID of a chat session: one entry of the agent's endless chat between two dividers. */
export const ChatSessionId = z.int().positive();
export type ChatSessionId = z.infer<typeof ChatSessionId>;

export const ChatMessageId = z.int().positive();
export type ChatMessageId = z.infer<typeof ChatMessageId>;

const UtcTime = z.iso.datetime();

/** A tool call of an answer as one line; the app shows them collapsed (spec §11.1). */
export const ChatTool = z.object({ title: z.string(), kind: z.string(), status: z.string() });
export type ChatTool = z.infer<typeof ChatTool>;

/** A message of the endless chat (spec §9.4). Times are UTC ISO strings. */
export const ChatMessage = z.object({
  id: ChatMessageId,
  agentId: AgentId,
  /** A change of it between two messages is the divider of a new session. */
  chatSessionId: ChatSessionId,
  role: ChatRole,
  /** The queue entry of the turn; `null` for a notice. */
  kind: QueueKind.nullable(),
  /** The queue entry the message belongs to. */
  requestId: RequestId,
  text: z.string(),
  status: ChatMessageStatus,
  /** Why an `aborted` answer ended, e.g. `time-limit` for "abgebrochen (Zeitlimit)". */
  abortReason: TurnAbortReason.nullable(),
  /** A `chat.*` code: why the turn failed, or what a notice says. */
  errorCode: z.string().nullable(),
  tools: z.array(ChatTool),
  omittedTools: z.int().min(0),
  taubeSessionId: TaubeSessionId.nullable(),
  turnNumber: z.int().nullable(),
  createdAt: UtcTime,
});
export type ChatMessage = z.infer<typeof ChatMessage>;

/** Body of `POST /api/chat/:agentId/messages`. */
export const SendMessageInput = z.strictObject({
  content: z.string().min(1),
  /** After a pause "Fortsetzen" is preselected (spec §9.4). */
  mode: SendMode.default('continue'),
});
export type SendMessageInput = z.infer<typeof SendMessageInput>;

/** Query of `GET /api/chat/:agentId/messages`: the page before the message `before`. */
export const ChatPageQuery = z.strictObject({
  before: z.coerce.number().pipe(ChatMessageId).optional(),
  limit: z.coerce.number().pipe(z.int().min(1).max(CHAT_PAGE_SIZE)).default(CHAT_PAGE_SIZE),
});
export type ChatPageQuery = z.infer<typeof ChatPageQuery>;

/** A page of the history, oldest first; `nextBefore` loads the page before it. */
export const ChatPage = z.object({
  messages: z.array(ChatMessage),
  nextBefore: ChatMessageId.nullable(),
});
export type ChatPage = z.infer<typeof ChatPage>;

/** A message that waits for the end of the running turn (spec §2.3, §11.1). */
export const WaitingEntry = z.object({
  requestId: RequestId,
  kind: QueueKind,
  content: z.string(),
  createdAt: UtcTime,
});
export type WaitingEntry = z.infer<typeof WaitingEntry>;

/** What the chat shows above the input field (spec §9.4, §11.1). */
export const ChatState = z.object({
  agentId: AgentId,
  /** After a pause the app offers "Fortsetzen" and "Neu beginnen". */
  paused: z.boolean(),
  /** The session the next message continues; `null` when it starts a new one. */
  chatSessionId: ChatSessionId.nullable(),
  /** The queue entry whose turn runs. */
  runningRequestId: RequestId.nullable(),
  waiting: z.array(WaitingEntry),
});
export type ChatState = z.infer<typeof ChatState>;
