import { sessionStatuses, type TurnDelta } from '@losoft/taube/contract';
import { err, ok } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { TAUBE_ERROR } from '../error-codes.constants';
import { contractSchema } from './contract-schema';
import { parseWith, type ParseResult } from './json';
import { SnapshotFields, TurnEventSchema } from './turns';

const Status = z.enum(sessionStatuses);
const Seq = { seq: z.number().int().min(0) } as const;

// One schema per line type of the contract's `TurnDelta`; the table in the CLI guide
// says what a reader does with each.
const DELTA_SCHEMAS = {
  snapshot: z.looseObject({ type: z.literal('snapshot'), ...Seq, ...SnapshotFields }),
  turn: z.looseObject({
    type: z.literal('turn'),
    ...Seq,
    turn: z.looseObject({
      number: z.number().int(),
      startedAt: z.string(),
      prompt: z.string(),
      status: Status,
    }),
  }),
  turn_update: z.looseObject({
    type: z.literal('turn_update'),
    ...Seq,
    turn: z.number().int(),
    fields: z.looseObject({}),
  }),
  event: z.looseObject({
    type: z.literal('event'),
    ...Seq,
    turn: z.number().int().nullable(),
    index: z.number().int().min(0),
    event: TurnEventSchema,
  }),
  text: z.looseObject({
    type: z.literal('text'),
    ...Seq,
    turn: z.number().int(),
    index: z.number().int().min(0).nullable(),
    responseAppend: z.string(),
    append: z.string().optional(),
    at: z.string().optional(),
  }),
  turn_end: z.looseObject({
    type: z.literal('turn_end'),
    ...Seq,
    turn: z.number().int(),
    status: Status,
    finishedAt: z.string().nullable(),
    stopReason: z.string().nullable(),
  }),
  message: z.looseObject({
    type: z.literal('message'),
    ...Seq,
    message: z.looseObject({ messageId: z.string(), status: z.string() }),
  }),
  session: z.looseObject({
    type: z.literal('session'),
    ...Seq,
    status: Status,
    available: z.boolean(),
  }),
} as const;

const DeltaTag = z.looseObject({ type: z.string(), seq: z.number().int().min(0) });
const KNOWN_TYPES: readonly string[] = Object.keys(DELTA_SCHEMAS);

/**
 * One line of `taube sessions turns <id> --watch --deltas`. `delta` is undefined for a
 * line type this library does not know: a later Taube release may add one, and the
 * contract says readers skip it. `seq` is read in both cases, so a skipped line is no gap.
 */
export interface DeltaLine {
  readonly seq: number;
  readonly delta: TurnDelta | undefined;
}

export function parseDeltaLine(line: string): ParseResult<DeltaLine> {
  const tag = parseWith(line, DeltaTag);
  if (!tag.ok) return tag;
  const { type, seq } = tag.value;
  if (!KNOWN_TYPES.includes(type)) return ok({ seq, delta: undefined });
  const parsed = parseWith(
    line,
    contractSchema<TurnDelta>(DELTA_SCHEMAS[type as keyof typeof DELTA_SCHEMAS]),
  );
  return parsed.ok ? ok({ seq, delta: parsed.value }) : err(TAUBE_ERROR.invalidOutput);
}
