import {
  MAX_EVENT_MESSAGE_BYTES,
  RESUME_PARAMS,
  ServerMessage,
  type EventCatalog,
  type RealtimeEvent,
} from '@taube-bot/platform/realtime/contracts';

export type RealtimeLog = (message: string, fields: Readonly<Record<string, unknown>>) => void;

export interface MessageHandlers<Catalog extends EventCatalog> {
  readonly events: Catalog;
  readonly onEvent: (event: RealtimeEvent<Catalog>) => void;
  readonly onResync: () => void;
  /** A connection is up: the server greeted it with `hello` or `resync`. */
  readonly onGreeting: () => void;
  /** An event did not follow `lastSeq`: some were lost on the way, so reconnect and catch up. */
  readonly onGap: () => void;
  readonly log: RealtimeLog;
}

/** Where the client stands in the server's stream; unknown before the first greeting. */
interface Position {
  stream: string | undefined;
  lastSeq: number;
}

/**
 * The server never sends more than `MAX_EVENT_MESSAGE_BYTES`; UTF-8 has at least as many
 * bytes as the string has UTF-16 units, so a longer string is never a valid message.
 */
function parseMessage(data: unknown): ServerMessage | undefined {
  const text = String(data);
  if (text.length > MAX_EVENT_MESSAGE_BYTES) return undefined;
  try {
    const parsed = ServerMessage.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function handleEvent<Catalog extends EventCatalog>(
  { seq, type, payload }: { seq: number; type: string; payload: unknown },
  handlers: MessageHandlers<Catalog>,
): void {
  const parsed = handlers.events[type]?.safeParse(payload);
  if (parsed === undefined || !parsed.success) {
    handlers.log('realtime event dropped', { type, seq });
    return;
  }
  handlers.onEvent({ seq, type, payload: parsed.data } as RealtimeEvent<Catalog>);
}

function apply<Catalog extends EventCatalog>(
  position: Position,
  message: ServerMessage,
  handlers: MessageHandlers<Catalog>,
): void {
  switch (message.kind) {
    case 'hello':
      if (position.stream === undefined) position.lastSeq = message.seq;
      position.stream = message.stream;
      handlers.onGreeting();
      return;
    case 'resync':
      position.stream = message.stream;
      position.lastSeq = message.seq;
      handlers.onGreeting();
      handlers.onResync();
      return;
    case 'heartbeat':
      return;
    case 'event':
      if (message.seq !== position.lastSeq + 1) {
        handlers.log('realtime events missing', { lastSeq: position.lastSeq, seq: message.seq });
        handlers.onGap();
        return;
      }
      // The server sent it, so the next reconnect resumes after it even when it is dropped.
      position.lastSeq = message.seq;
      handleEvent(message, handlers);
      return;
  }
}

/**
 * Checks every message of the server (spec §10.4), hands valid events on and remembers
 * stream and `lastSeq` for the next reconnect (spec §11.5).
 */
export function createStreamPosition<Catalog extends EventCatalog>(
  handlers: MessageHandlers<Catalog>,
) {
  const position: Position = { stream: undefined, lastSeq: 0 };
  return {
    /** The URL of the next connection: resumes after `lastSeq` once a stream is known. */
    url(base: string): string {
      if (position.stream === undefined) return base;
      const query = new URLSearchParams({
        [RESUME_PARAMS.stream]: position.stream,
        [RESUME_PARAMS.lastSeq]: String(position.lastSeq),
      });
      return `${base}?${query.toString()}`;
    },
    receive(data: unknown): void {
      const message = parseMessage(data);
      if (message === undefined) handlers.log('realtime message dropped', {});
      else apply(position, message, handlers);
    },
  };
}
