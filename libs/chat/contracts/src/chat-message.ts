import { AGENT_ID_PATTERN } from '@taube-bot/agents/contracts';
import { QueueKind } from '@taube-bot/queue/contracts';
import {
  ContainerState,
  FailureCause,
  StartPhase,
  TurnAbortReason,
} from '@taube-bot/runtime/contracts';
import { AgentId, RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import {
  CHAT_MESSAGE_STATUSES,
  CHAT_PAGE_SIZE,
  CHAT_ROLES,
  CHAT_SETUP_OUTPUT_LINE_MAX_CHARS,
  CHAT_SETUP_OUTPUT_MAX_LINES,
  CHAT_TOOL_FIELD_MAX_CHARS,
  CHAT_TOOL_TITLE_MAX_CHARS,
  SEND_MODES,
} from './chat.constants';

export const ChatRole = z.enum(CHAT_ROLES);
export type ChatRole = z.infer<typeof ChatRole>;

export const ChatMessageStatus = z.enum(CHAT_MESSAGE_STATUSES);
export type ChatMessageStatus = z.infer<typeof ChatMessageStatus>;

export const SendMode = z.enum(SEND_MODES);
export type SendMode = z.infer<typeof SendMode>;

/** ID of a conversation in the agent history. */
export const ChatSessionId = z.int().positive();
export type ChatSessionId = z.infer<typeof ChatSessionId>;

export const ChatMessageId = z.int().positive();
export type ChatMessageId = z.infer<typeof ChatMessageId>;

const UtcTime = z.iso.datetime();

/** A tool call of an answer as one line; the app shows them collapsed (spec §11.1). */
const ToolField = z.string().max(CHAT_TOOL_FIELD_MAX_CHARS);
export const ChatTool = z.object({
  title: z.string().max(CHAT_TOOL_TITLE_MAX_CHARS),
  kind: ToolField,
  status: ToolField,
});
export type ChatTool = z.infer<typeof ChatTool>;

/** A message in one conversation (spec §9.4). Times are UTC ISO strings. */
export const ChatMessage = z.object({
  section: z.object({ title: z.string(), previousMessageId: ChatMessageId.nullable() }).optional(),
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

/** `:requestId` of a chat route: a queue entry's UUID or another short token. */
export const RequestIdParam = z
  .string()
  .regex(/^[A-Za-z0-9-]{1,100}$/)
  .pipe(RequestId);

/** Body of `POST /api/chat/:agentId/messages`. */
export const SendMessageInput = z
  .strictObject({
    chatSessionId: ChatSessionId.optional(),
    explicitResume: z.boolean().optional(),
    withoutMemory: z.boolean().optional(),
    replyTo: RequestId.optional(),
    content: z.string().refine((text) => text.trim() !== '', 'must not be blank'),
    mode: SendMode.default('continue'),
  })
  .refine((v) => !v.withoutMemory || v.mode === 'new')
  .refine((v) => v.chatSessionId === undefined || v.mode === 'continue');
export type SendMessageInput = z.infer<typeof SendMessageInput>;

/** Query of `GET /api/chat/:agentId/messages`: the page before the message `before`. */
export const ChatPageQuery = z.strictObject({
  requestId: RequestIdParam.optional(),
  chatSessionId: z.coerce.number().pipe(ChatSessionId).optional(),
  before: z.coerce.number().pipe(ChatMessageId).optional(),
  limit: z.coerce.number().pipe(z.int().min(1).max(CHAT_PAGE_SIZE)).default(CHAT_PAGE_SIZE),
});
export type ChatPageQuery = z.infer<typeof ChatPageQuery>;

/** A page of the history, oldest first; `nextBefore` loads the page before it. */
export const ChatPage = z.object({
  canResume: z.boolean().optional(),
  messages: z.array(ChatMessage),
  nextBefore: ChatMessageId.nullable(),
});
export type ChatPage = z.infer<typeof ChatPage>;

/** A message that waits for the end of the running turn (spec §2.3, §11.1). */
export const WaitingEntry = z.object({
  chatSessionId: ChatSessionId.nullable().optional(),
  requestId: RequestId,
  kind: QueueKind,
  content: z.string(),
  createdAt: UtcTime,
});
export type WaitingEntry = z.infer<typeof WaitingEntry>;

/**
 * What the chat shows of the agent's container (spec §2.1): the state with its sub-phase or
 * cause, and the sub-agents that run beside it.
 */
export const ChatContainer = z.object({
  state: ContainerState,
  /** Set while `starting`. */
  phase: StartPhase.nullable(),
  /** Set while `error`: why the start or the run failed. */
  cause: FailureCause.nullable(),
  /** Set while `error`: `start` after a failed start (retries apply), `run` after a crash. */
  during: z.enum(['start', 'run']).nullable(),
  /** Sub-agents that run or wait beside the main agent (`ready`, `working`). */
  subagents: z.int().min(0),
});
export type ChatContainer = z.infer<typeof ChatContainer>;

/** What the chat shows above the input field (spec §9.4, §11.1). */
export const ChatState = z.object({
  agentId: AgentId,
  /** After a pause only an explicit resume continues this session. */
  paused: z.boolean(),
  /** The session the next message continues; `null` when it starts a new one. */
  chatSessionId: ChatSessionId.nullable(),
  /** The queue entry whose turn runs. */
  runningRequestId: RequestId.nullable(),
  /** Conversation receiving the active turn, including routine or delayed feedback. */
  runningSessionId: ChatSessionId.nullable().optional(),
  /** The first `CHAT_STATE_WAITING_MAX` waiting messages, oldest first. */
  waiting: z.array(WaitingEntry),
  waitingTotal: z.int().min(0),
  /** `false` while the server has no launcher: messages wait and no container starts. */
  containersAvailable: z.boolean(),
  container: ChatContainer,
  /** The last lines of the last setup script while the container is in `error` (spec §2.2). */
  setupOutput: z
    .array(z.string().max(CHAT_SETUP_OUTPUT_LINE_MAX_CHARS))
    .max(CHAT_SETUP_OUTPUT_MAX_LINES),
});
export type ChatState = z.infer<typeof ChatState>;

/** `:agentId` of a chat route: the slug form of an agent ID (spec §9.1). */
export const AgentIdParam = z.string().regex(AGENT_ID_PATTERN).pipe(AgentId);

export const SESSION_TITLE_MAX = 100;
export const ChatSessionSummary = z.object({
  chatSessionId: ChatSessionId,
  title: z.string(),
  updatedAt: UtcTime,
  sectionCount: z.int().optional(),
  memoryCount: z.int().optional(),
  messageCount: z.int().nonnegative(),
  canResume: z.boolean(),
});
export type ChatSessionSummary = z.infer<typeof ChatSessionSummary>;
export const ChatSessionPage = z.object({
  sessions: z.array(ChatSessionSummary),
  nextOffset: z.int().nonnegative().nullable(),
});
export type ChatSessionPage = z.infer<typeof ChatSessionPage>;
export const ChatSessionQuery = z.strictObject({
  offset: z.coerce.number().pipe(z.int().nonnegative()).default(0),
});
export const RenameChatSession = z.strictObject({
  title: z.string().trim().min(1).max(SESSION_TITLE_MAX),
});

export const LIVE_TOOLS_MAX = 30;
export const LiveActivity = z.object({
  requestId: RequestId.nullable(),
  tools: z
    .array(
      ChatTool.extend({
        index: z.int().nonnegative(),
        startedAt: UtcTime,
        finishedAt: UtcTime.nullable(),
      }),
    )
    .max(LIVE_TOOLS_MAX),
});
export type LiveActivity = z.infer<typeof LiveActivity>;
