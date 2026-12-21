import * as z from 'zod';
import { RESUME_PARAMS } from './realtime.constants';

/** Sequence number of an event; the first event of a stream has 1, 0 means "none yet". */
export const Seq = z.number().int().nonnegative();
export type Seq = z.infer<typeof Seq>;

/** A stream lives as long as one server process; its sequence numbers start at 1. */
export const StreamId = z.uuid();
export type StreamId = z.infer<typeof StreamId>;

/** First message of a connection that continues where the client left off (or starts fresh). */
export const HelloMessage = z.object({ kind: z.literal('hello'), stream: StreamId, seq: Seq });

/**
 * First message when the events after the client's `lastSeq` are gone (too old, or another
 * stream after a server restart): the client reloads its state and continues from `seq`.
 */
export const ResyncMessage = z.object({ kind: z.literal('resync'), stream: StreamId, seq: Seq });

export const HeartbeatMessage = z.object({ kind: z.literal('heartbeat') });

/** One domain event. `payload` is checked against the schema of `type` by the receiver. */
export const EventMessage = z.object({
  kind: z.literal('event'),
  seq: Seq,
  type: z.string(),
  payload: z.unknown(),
});
export type EventMessage = z.infer<typeof EventMessage>;

export const ServerMessage = z.discriminatedUnion('kind', [
  HelloMessage,
  ResyncMessage,
  HeartbeatMessage,
  EventMessage,
]);
export type ServerMessage = z.infer<typeof ServerMessage>;

/**
 * Query of the upgrade request: nothing on the first connect, both values to resume. The number
 * is parsed from digits, not with `z.coerce`: that would keep the bigint and date schemas in the
 * initial bundle of the app, which imports this file.
 */
export const ResumeQuery = z.union([
  z.strictObject({}),
  z.strictObject({
    [RESUME_PARAMS.stream]: StreamId,
    [RESUME_PARAMS.lastSeq]: z.string().regex(/^\d+$/).transform(Number).pipe(Seq),
  }),
]);
export type ResumeQuery = z.infer<typeof ResumeQuery>;
