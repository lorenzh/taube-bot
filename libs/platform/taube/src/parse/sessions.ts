import type { SessionRecord } from '@losoft/taube/contract';
import { ok } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { contractSchema } from './contract-schema';
import { parseWith, type ParseResult } from './json';
import { SessionRecordSchema } from './session-record';

/** A session of `sessions wait --include-result`: the record and the last answer. */
export type WaitedSession = SessionRecord & {
  /** The answer of the waited turn; null when the turn failed or was interrupted. */
  readonly result?: string | null;
  readonly turnNumber?: number;
};

const WaitedSessionSchema = contractSchema<WaitedSession>(
  SessionRecordSchema.and(
    z.looseObject({ result: z.string().nullish(), turnNumber: z.number().int().optional() }),
  ),
);

const SessionList = z.looseObject({ sessions: z.array(SessionRecordSchema) });
const WaitedSessions = z.looseObject({ sessions: z.array(WaitedSessionSchema) });

/** `taube sessions list`; the hint about other callers' sessions is dropped. */
export function parseSessionList(stdout: string): ParseResult<SessionRecord[]> {
  const parsed = parseWith(stdout, SessionList);
  return parsed.ok ? ok(parsed.value.sessions) : parsed;
}

export function parseWaitedSessions(stdout: string): ParseResult<WaitedSession[]> {
  const parsed = parseWith(stdout, WaitedSessions);
  return parsed.ok ? ok(parsed.value.sessions) : parsed;
}
