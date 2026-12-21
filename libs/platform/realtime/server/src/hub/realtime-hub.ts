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
import { createConnectionRegistry } from './connection-registry';
import { createEventBuffer, type EventBuffer } from './event-buffer';
import { startHeartbeat } from './heartbeat';
import { checkPayload } from './payload-check';

/** Limits of the hub; the defaults fit one user with a few devices and tabs. */
export interface HubLimits {
  /** Events a reconnecting client can catch up on before it has to resync. */
  readonly bufferEvents: number;
  /** UTF-8 bytes of those events together. */
  readonly bufferBytes: number;
  /**
   * UTF-8 bytes one reconnect may replay. It stays below the backpressure limit, so a long
   * catch-up gets `resync` instead of tripping the slow-client defence on every reconnect.
   */
  readonly replayBytes: number;
  readonly connectionsPerSession: number;
  readonly connections: number;
}

export const DEFAULT_HUB_LIMITS: HubLimits = {
  bufferEvents: 1000,
  bufferBytes: 8 * 1024 * 1024,
  replayBytes: 512 * 1024,
  connectionsPerSession: 8,
  connections: 32,
};

/** One open WebSocket, as the hub sees it. */
export interface RealtimeConnection {
  /** False when the socket cannot take the message: dropped, or too much is still unsent. */
  send(text: string): boolean;
  close(code: number, reason: string): void;
  /** Ends the connection at once, without waiting for unsent data. */
  terminate(): void;
  /** Whether the session of the upgrade request is still valid. */
  isSignedIn(): Promise<boolean>;
}

/** A place for one connection, taken before the upgrade. */
export interface Admission {
  /** Greets the connection and replays what it missed, or asks it to resync. */
  open(connection: RealtimeConnection, resume: ResumeQuery): void;
  /** The upgrade did not happen; frees the place. */
  cancel(): void;
}

export interface RealtimeHubOptions<Catalog extends EventCatalog> {
  readonly events: Catalog;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly limits?: Partial<HubLimits>;
  /** Fixed in tests; a new UUID per server process otherwise. */
  readonly streamId?: string;
}

type PublishError = typeof REALTIME_ERROR.invalidEvent | typeof REALTIME_ERROR.eventTooLarge;

export interface RealtimeHub<Catalog extends EventCatalog> {
  /** Checks type, schema and size, numbers the event and sends it to every connection. */
  publish<Type extends EventType<Catalog>>(
    type: Type,
    payload: z.input<Catalog[Type]>,
  ): Result<number, PublishError>;
  /** Takes a place for a connection of the session, or refuses when it or the server is full. */
  admit(sessionId: string): Result<Admission, typeof REALTIME_ERROR.tooManyConnections>;
  /** The socket closed; frees its place. */
  close(connection: RealtimeConnection): void;
  /** Ends the heartbeat. */
  stop(): void;
}

/** What the routes need from the hub: connections come and go. */
export type RealtimeConnections = Pick<RealtimeHub<EventCatalog>, 'admit' | 'close'>;

const encode = (message: ServerMessage): string => JSON.stringify(message);

/** A first connect has nothing to catch up on; another stream means the server restarted. */
function missedEvents(buffer: EventBuffer, stream: string, resume: ResumeQuery) {
  if (!('stream' in resume)) return [];
  return resume.stream === stream ? buffer.since(resume.lastSeq) : undefined;
}

const totalBytes = (texts: readonly string[]) =>
  texts.reduce((sum, text) => sum + Buffer.byteLength(text), 0);

/**
 * `hello` and what the connection missed, or `resync` when that left the buffer or is more
 * than `replayBytes`.
 */
function greeting(
  buffer: EventBuffer,
  { stream, resume, replayBytes }: { stream: string; resume: ResumeQuery; replayBytes: number },
): string[] {
  const seq = buffer.latestSeq();
  const replay = missedEvents(buffer, stream, resume);
  if (replay === undefined || totalBytes(replay) > replayBytes)
    return [encode({ kind: 'resync', stream, seq })];
  return [encode({ kind: 'hello', stream, seq }), ...replay];
}

export function createRealtimeHub<Catalog extends EventCatalog>(
  options: RealtimeHubOptions<Catalog>,
): RealtimeHub<Catalog> {
  const { events, clock, logger } = options;
  const limits = { ...DEFAULT_HUB_LIMITS, ...options.limits };
  const stream = options.streamId ?? randomUUID();
  const { bufferEvents: maxEvents, bufferBytes: maxBytes, replayBytes } = limits;
  const buffer = createEventBuffer({ maxEvents, maxBytes });
  const registry = createConnectionRegistry({
    perSession: limits.connectionsPerSession,
    total: limits.connections,
    logger,
  });
  const { deliver, end } = registry;
  const heartbeat = startHeartbeat({ clock, logger, connections: registry.list, deliver, end });

  return {
    publish(type, payload) {
      const seq = buffer.latestSeq() + 1;
      const checked = checkPayload({ schema: events[type], type, payload, seq, logger });
      if (!checked.ok) return checked;
      buffer.append(seq, checked.value);
      registry.list().forEach((connection) => deliver(connection, checked.value));
      return ok(seq);
    },
    admit(sessionId) {
      if (!registry.reserve(sessionId)) return err(REALTIME_ERROR.tooManyConnections);
      return ok({
        open(connection, resume) {
          registry.add(connection, sessionId);
          const texts = greeting(buffer, { stream, resume, replayBytes });
          texts.forEach((text) => deliver(connection, text));
        },
        cancel: () => registry.release(sessionId),
      });
    },
    close: registry.forget,
    stop: () => heartbeat.stop(),
  };
}
