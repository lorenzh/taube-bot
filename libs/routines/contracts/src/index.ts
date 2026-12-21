import * as z from 'zod';
import { AgentId } from '@taube-bot/shared/contracts';
export const RoutineInput = z.strictObject({
  name: z.string().trim().min(1).max(100),
  schedule: z.string().trim().min(1).max(120),
  prompt: z.string().trim().min(1).max(16000),
  notify: z.enum(['always', 'on-error', 'never']).default('on-error'),
  catchUp: z.enum(['once', 'skip']).default('once'),
  enabled: z.boolean().default(true),
});
export type RoutineInput = z.infer<typeof RoutineInput>;
export const Routine = RoutineInput.extend({
  id: z.string(),
  agentId: AgentId,
  timezone: z.string(),
  nextRun: z.string().nullable(),
  lastRun: z.string().nullable(),
  lastStatus: z.string().nullable(),
});
export type Routine = z.infer<typeof Routine>;
const id = z.uuid();
export const RoutineCommand = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list') }),
  z.strictObject({ action: z.literal('history'), id }),
  z.strictObject({ action: z.literal('add'), input: RoutineInput }),
  z.strictObject({
    action: z.literal('update'),
    id,
    input: RoutineInput.extend({
      notify: RoutineInput.shape.notify.removeDefault(),
      catchUp: RoutineInput.shape.catchUp.removeDefault(),
      enabled: z.boolean(),
    }).partial(),
  }),
  z.strictObject({ action: z.literal('remove'), id }),
  z.strictObject({ action: z.literal('pause'), id }),
]);
export type RoutineCommand = z.infer<typeof RoutineCommand>;
export const HistoryItem = z.object({ at: z.string(), status: z.string(), result: z.string() });
export const RoutineAnswer = z.object({
  timezone: z.string(),
  routines: z.array(Routine),
  history: z.array(HistoryItem),
  error: z.enum(['limit', 'schedule', 'missing']).nullable(),
});
export type RoutineAnswer = z.infer<typeof RoutineAnswer>;
