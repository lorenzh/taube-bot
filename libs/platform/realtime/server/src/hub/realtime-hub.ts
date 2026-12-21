import {
  REALTIME_ERROR,
  type EventCatalog,
  type EventType,
  type ResumeQuery,
  type ServerMessage,
} from '@taube-bot/platform/realtime/contracts';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import { err, ok, type Result } from '@taube-bot/shared/contracts';
import { randomUUID } from 'node:crypto';
import type * as z from 'zod';
import { createEventBuffer, type EventBuffer } from './event-buffer';
import { startHeartbeat } from './heartbeat';

/** Events a reconnecting client can catch up on before it has to resync. */
export const DEFAULT_BUFFER_SIZE = 1000;

/** One open WebSocket, as the hub sees it. */
export interface RealtimeConnection {
  send(text: string): void;
  close(code: number, reason: string): void;
  /** Whether the session of the upgrade request is still valid. */
  isSignedIn(): Promise<boolean>;
}

export interface RealtimeHubOptions<Catalog extends EventCatalog> {
  readonly events: Catalog;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly bufferSize?: number;
  /** Fixed in tests; a new UUID per server process otherwise. */
  readonly streamId?: string;
}

export interface RealtimeHub<Catalog extends EventCatalog> {
  /** Checks the payload against the catalog, numbers the event and sends it to every connection. */
  publish<Type extends EventType<Catalog>>(
    type: Type,
    payload: z.input<Catalog[Type]>,
  ): Result<number, typeof REALTIME_ERROR.invalidEvent>;
  /** Greets a new connection and replays what it missed, or asks it to resync. */
  open(connection: RealtimeConnection, resume: ResumeQuery): void;
  close(connection: RealtimeConnection): void;
  /** Ends the heartbeat. */
  stop(): void;
}

/** What the routes need from the hub: connections come and go. */
export type RealtimeConnections = Pick<RealtimeHub<EventCatalog>, 'open' | 'close'>;

const encode = (message: ServerMessage): string => JSON.stringify(message);

function missedEvents(buffer: EventBuffer, stream: string, resume: ResumeQuery) {
  if (!('stream' in resume)) return [];
  return resume.stream === stream ? buffer.since(resume.lastSeq) : undefined;
}

/**
 * The first messages of a connection: `hello` and what it missed, or `resync` when the
 * missed events left the buffer. A first connect has nothing to catch up on; another
 * stream means the server restarted.
 */
function greeting(buffer: EventBuffer, stream: string, resume: ResumeQuery): ServerMessage[] {
  const seq = buffer.latestSeq();
  const missed = missedEvents(buffer, stream, resume);
  if (missed === undefined) return [{ kind: 'resync', stream, seq }];
  return [{ kind: 'hello', stream, seq }, ...missed];
}

/** The checked payload, or `undefined` after logging why it was dropped (spec §10.4). */
function checkPayload(
  schema: z.ZodType | undefined,
  type: string,
  payload: unknown,
  logger: Logger,
) {
  const parsed = schema?.safeParse(payload);
  if (parsed?.success) return { payload: parsed.data };
  const paths = parsed?.error.issues.map(({ path }) => path.join('.')) ?? [];
  logger.warn('realtime event dropped: invalid payload', { type, paths });
  return undefined;
}

export function createRealtimeHub<Catalog extends EventCatalog>(
  options: RealtimeHubOptions<Catalog>,
): RealtimeHub<Catalog> {
  const { events, clock, logger, bufferSize = DEFAULT_BUFFER_SIZE } = options;
  const stream = options.streamId ?? randomUUID();
  const buffer = createEventBuffer(bufferSize);
  const connections = new Set<RealtimeConnection>();
  const heartbeat = startHeartbeat({ clock, logger, connections });

  return {
    publish(type, payload) {
      const checked = checkPayload(events[type], type, payload, logger);
      if (checked === undefined) return err(REALTIME_ERROR.invalidEvent);
      const event = { kind: 'event', seq: buffer.latestSeq() + 1, type, ...checked } as const;
      buffer.append(event);
      const text = encode(event);
      connections.forEach((connection) => connection.send(text));
      return ok(event.seq);
    },
    open(connection, resume) {
      greeting(buffer, stream, resume).forEach((message) => connection.send(encode(message)));
      connections.add(connection);
    },
    close: (connection) => connections.delete(connection),
    stop: () => heartbeat.stop(),
  };
}
