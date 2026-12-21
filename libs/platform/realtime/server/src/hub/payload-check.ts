import { MAX_EVENT_MESSAGE_BYTES, REALTIME_ERROR } from '@taube-bot/platform/realtime/contracts';
import type { Logger } from '@taube-bot/platform/server-kit';
import { err, ok, type Result } from '@taube-bot/shared/contracts';
import type * as z from 'zod';

export interface PayloadCheck {
  readonly schema: z.ZodType | undefined;
  readonly type: string;
  readonly payload: unknown;
  readonly seq: number;
  readonly logger: Logger;
}

/**
 * The encoded event message, or the reason it is dropped (spec §10.4): a payload that does
 * not match the schema of its type, or a message over `MAX_EVENT_MESSAGE_BYTES`. Both are logged
 * with the type only, never the payload.
 */
export function checkPayload({
  schema,
  type,
  payload,
  seq,
  logger,
}: PayloadCheck): Result<
  string,
  typeof REALTIME_ERROR.invalidEvent | typeof REALTIME_ERROR.eventTooLarge
> {
  const parsed = schema?.safeParse(payload);
  if (!parsed?.success) {
    const paths = parsed?.error.issues.map(({ path }) => path.join('.')) ?? [];
    logger.warn('realtime event dropped: invalid payload', { type, paths });
    return err(REALTIME_ERROR.invalidEvent);
  }
  const text = JSON.stringify({ kind: 'event', seq, type, payload: parsed.data });
  const bytes = Buffer.byteLength(text);
  if (bytes > MAX_EVENT_MESSAGE_BYTES) {
    logger.warn('realtime event dropped: too large', { type, bytes });
    return err(REALTIME_ERROR.eventTooLarge);
  }
  return ok(text);
}
