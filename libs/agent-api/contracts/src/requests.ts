import { ChatMessageId } from '@taube-bot/chat/contracts';
import * as z from 'zod';
import { AGENT_API_LIMITS } from './agent-api.constants';

/** Body of `POST /notify` (`ta notify TEXT`, spec §4.2). */
export const NotifyInput = z.strictObject({
  text: z.string().trim().min(1).max(AGENT_API_LIMITS.notifyTextChars),
});
export type NotifyInput = z.infer<typeof NotifyInput>;

/** Query of `GET /chat/:agentId` (`ta chat history --agent ID`, spec §4.2): older messages first. */
export const ChatHistoryQuery = z.strictObject({
  before: z.coerce.number().pipe(ChatMessageId).optional(),
  limit: z.coerce
    .number()
    .pipe(z.int().min(1).max(AGENT_API_LIMITS.historyMaxLimit))
    .default(AGENT_API_LIMITS.historyDefaultLimit),
});
export type ChatHistoryQuery = z.infer<typeof ChatHistoryQuery>;

export const SubagentStatus = z.enum(['all', 'finished', 'running']);
export const SubagentList = z.array(
  z.object({
    id: z.string(),
    parentId: z.string().nullable(),
    requestId: z.string().nullable(),
    title: z.string(),
    target: z.string(),
    model: z.string().nullable(),
    effort: z.string().nullable(),
    status: z.string(),
    durationMs: z.number(),
    result: z.string().nullable(),
    scope: z.array(z.string()),
  }),
);

export const SubagentOffset = z
  .string()
  .regex(/^[0-9]{1,9}$/)
  .transform(Number);
