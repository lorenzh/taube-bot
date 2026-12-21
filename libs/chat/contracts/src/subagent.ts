import * as z from 'zod';
import { ChatTool } from './chat-message';

const optionalText = z.string().nullable();
export const Subagent = z.object({
  id: z.string(),
  title: z.string(),
  parentId: optionalText,
  grandchild: z.boolean(),
  startedAt: z.string(),
  endedAt: optionalText,
  status: z.enum(['queued', 'running', 'completed', 'failed', 'interrupted']),
  target: z.string(),
  model: optionalText,
  effort: optionalText,
  requestId: optionalText,
  lastEvent: z.string(),
  result: optionalText,
  prompt: optionalText,
});
export type Subagent = z.infer<typeof Subagent>;
export const SubagentDetail = z.object({
  row: Subagent,
  turns: z
    .array(
      z.object({
        prompt: z.string(),
        response: z.string(),
        tools: z.array(ChatTool),
        omitted: z.int().nonnegative().default(0),
      }),
    )
    .nullable(),
});
export type SubagentDetail = z.infer<typeof SubagentDetail>;
