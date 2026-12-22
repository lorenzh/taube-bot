import { sessionStatuses, type TurnsSnapshot } from '@losoft/taube/contract';
import * as z from 'zod';
import { contractSchema } from './contract-schema';
import { parseWith, type ParseResult } from './json';

const Status = z.enum(sessionStatuses);
const Time = z.string().nullable();

/** Validate tool fields consumed by chat. Other variants remain open. */
const ToolEventSchema = z.object({
  type: z.literal('tool'),
  toolCallId: z.string(),
  title: z.string(),
  toolName: z.string().optional(),
  kind: z.enum([
    'read',
    'edit',
    'delete',
    'move',
    'search',
    'execute',
    'think',
    'fetch',
    'switch_mode',
    'other',
  ]),
  status: z.enum(['pending', 'in_progress', 'completed', 'failed']),
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime().nullable(),
});
export const TurnEventSchema = z.union([
  ToolEventSchema,
  z.looseObject({ type: z.string().refine((type) => type !== 'tool') }),
]);

export const TurnSchema = z.looseObject({
  number: z.number().int(),
  startedAt: z.string(),
  prompt: z.string(),
  response: z.string(),
  omittedEvents: z.number().int(),
  status: Status,
  firstOutputAt: Time,
  finishedAt: Time,
  stopReason: Time,
  events: z.array(TurnEventSchema).optional(),
});

/** The fields of a snapshot, as in `taube sessions turns` and as the first delta line. */
export const SnapshotFields = {
  sessionId: z.string(),
  available: z.boolean(),
  turns: z.array(TurnSchema),
  runEvents: z.array(TurnEventSchema).optional(),
} as const;

const TurnsSnapshotSchema = contractSchema<TurnsSnapshot>(z.looseObject(SnapshotFields));

/** `taube sessions turns <id> <scope>`: the whole conversation of a session. */
export const parseTurnsSnapshot = (stdout: string): ParseResult<TurnsSnapshot> =>
  parseWith(stdout, TurnsSnapshotSchema);
