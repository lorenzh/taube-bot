import type { SessionEvent } from '@losoft/taube/contract';
import { err, ok } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { TAUBE_ERROR } from '../error-codes.constants';
import { contractSchema } from './contract-schema';
import { parseWith, type ParseResult } from './json';
import { SessionRecordSchema } from './session-record';

const CALLER_EVENT_TYPES = ['question_asked', 'question_answered', 'question_closed', 'progress'];

const SESSION_EVENT_SCHEMAS = {
  snapshot: z.looseObject({ type: z.literal('snapshot'), sessions: z.array(SessionRecordSchema) }),
  status: z.looseObject({ type: z.literal('status'), session: SessionRecordSchema }),
} as const;

const CallerEvent = z.looseObject({ type: z.string(), sessionId: z.string() });
const Tag = z.looseObject({ type: z.string() });

/**
 * One line of `taube sessions watch --all`: a snapshot, a status change or caller
 * activity tagged with its session. Undefined for a line type this library does not
 * know, which readers skip (contract rule).
 */
export function parseSessionEventLine(line: string): ParseResult<SessionEvent | undefined> {
  const tag = parseWith(line, Tag);
  if (!tag.ok) return tag;
  const { type } = tag.value;
  if (type === 'snapshot' || type === 'status') {
    const parsed = parseWith(line, contractSchema<SessionEvent>(SESSION_EVENT_SCHEMAS[type]));
    return parsed.ok ? parsed : err(TAUBE_ERROR.invalidOutput);
  }
  if (!CALLER_EVENT_TYPES.includes(type)) return ok(undefined);
  return parseWith(line, contractSchema<SessionEvent>(CallerEvent));
}
