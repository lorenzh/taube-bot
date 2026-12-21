import type { SessionRecord } from '@losoft/taube/contract';
import { ok } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { contractSchema } from './contract-schema';
import { parseWith, type ParseResult } from './json';
import { SessionRecordSchema } from './session-record';

/**
 * The answer `--include-result` adds: the final assistant message (`final`) or the streamed
 * response of the latest completed turn (`transcript`) (Taube's parallel jobs guide).
 */
const WaitResultSchema = z.looseObject({
  text: z.string(),
  source: z.string(),
  turnNumber: z.number().int(),
});
export type WaitResult = z.infer<typeof WaitResultSchema>;

/** A session of `sessions wait --include-result`: the record and the last answer. */
export type WaitedSession = SessionRecord & {
  /** Null when the session failed or was interrupted, or the turn did not finish. */
  readonly result?: WaitResult | null;
  /** The run-local number of the latest recorded turn; null before the first turn. */
  readonly turnNumber?: number | null;
};

const WaitedSessionSchema = contractSchema<WaitedSession>(
  SessionRecordSchema.and(
    z.looseObject({ result: WaitResultSchema.nullish(), turnNumber: z.number().int().nullish() }),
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
