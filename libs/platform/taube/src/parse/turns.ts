import { sessionStatuses, type TurnsSnapshot } from '@losoft/taube/contract';
import * as z from 'zod';
import { contractSchema } from './contract-schema';
import { parseWith, type ParseResult } from './json';

const Status = z.enum(sessionStatuses);
const Time = z.string().nullable();

/** An event of a turn is checked for its tag only: readers skip variants they do not know. */
export const TurnEventSchema = z.looseObject({ type: z.string() });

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
