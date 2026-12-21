import {
  HEARTBEAT_INTERVAL_MS,
  REALTIME_CLOSE,
  type EventCatalog,
  type RealtimeEvent,
} from '@taube-bot/platform/realtime/contracts';
import { createStreamPosition, type RealtimeLog } from './stream-position';

/** Waits before the 1st, 2nd, … reconnect; the last one repeats until a connection is up. */
export const RECONNECT_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000] as const;
const LAST_DELAY_MS = 30_000;

/** Without any message for two heartbeats the connection counts as dead. */
export const SILENCE_LIMIT_MS = 2 * HEARTBEAT_INTERVAL_MS;

export type RealtimeStatus = 'connecting' | 'open' | 'reconnecting' | 'signed-out' | 'stopped';

/** The part of the browser's `WebSocket` the client uses. */
export interface RealtimeSocket {
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  close(): void;
}

export interface RealtimeTimers {
  set(callback: () => void, delayMs: number): number;
  clear(id: number): void;
}

export interface RealtimeClientOptions<Catalog extends EventCatalog> {
  /** `wss://<host>/ws`; see `realtimeUrl`. */
  readonly url: string;
  /** Payload schema per event type; other events are dropped. */
  readonly events: Catalog;
  readonly onEvent: (event: RealtimeEvent<Catalog>) => void;
  /** Events were lost (too old, or the server restarted): reload the state from the API. */
  readonly onResync: () => void;
  readonly onStatus?: (status: RealtimeStatus) => void;
  readonly createSocket?: (url: string) => RealtimeSocket;
  readonly timers?: RealtimeTimers;
  readonly log?: RealtimeLog;
}

export interface RealtimeClient {
  start(): void;
  stop(): void;
}

const browserTimers: RealtimeTimers = {
  set: (callback, delayMs) => window.setTimeout(callback, delayMs),
  clear: (id) => window.clearTimeout(id),
};

const warn: RealtimeLog = (message, fields) => console.warn(message, fields);

/** `wss://host/ws` for an app served over HTTPS, `ws://` for plain HTTP in development. */
export function realtimeUrl({ protocol, host }: Pick<Location, 'protocol' | 'host'>, path: string) {
  return `${protocol === 'https:' ? 'wss:' : 'ws:'}//${host}${path}`;
}

const reconnectDelay = (attempt: number): number =>
  RECONNECT_DELAYS_MS[Math.min(attempt, RECONNECT_DELAYS_MS.length - 1)] ?? LAST_DELAY_MS;

/** One pending timer at a time: the silence watch or the next reconnect. */
function singleTimer(timers: RealtimeTimers) {
  let id: number | undefined;
  return {
    schedule(callback: () => void, delayMs: number) {
      if (id !== undefined) timers.clear(id);
      id = timers.set(callback, delayMs);
    },
    clear() {
      if (id !== undefined) timers.clear(id);
      id = undefined;
    },
  };
}

/** Closes a socket without waiting for its close event, which a dead network delays. */
function abandon(socket: RealtimeSocket | undefined): void {
  if (socket === undefined) return;
  socket.onopen = socket.onmessage = socket.onclose = null;
  socket.close();
}

interface SocketListeners {
  readonly watchSilence: () => void;
  readonly receive: (data: unknown) => void;
  readonly closed: (code: number) => void;
}

function listen(socket: RealtimeSocket, { watchSilence, receive, closed }: SocketListeners) {
  socket.onopen = watchSilence;
  socket.onmessage = (event) => {
    watchSilence();
    receive(event.data);
  };
  socket.onclose = (event) => closed(event.code);
}

/**
 * The app's WebSocket (spec §11.5): checks every event against `events`, reconnects with
 * backoff, resumes after the last seen `seq` and gives up only when the session ended.
 */
export function createRealtimeClient<Catalog extends EventCatalog>(
  options: RealtimeClientOptions<Catalog>,
): RealtimeClient {
  const { url, onStatus = () => undefined } = options;
  const createSocket = options.createSocket ?? ((target: string) => new WebSocket(target));
  const timer = singleTimer(options.timers ?? browserTimers);
  let socket: RealtimeSocket | undefined;
  let attempt = 0;
  const onGreeting = () => {
    attempt = 0;
    onStatus('open');
  };
  const position = createStreamPosition({ ...options, log: options.log ?? warn, onGreeting });
  const drop = (status: RealtimeStatus) => {
    timer.clear();
    abandon(socket);
    socket = undefined;
    onStatus(status);
  };
  const reconnectLater = () => {
    drop('reconnecting');
    timer.schedule(connect, reconnectDelay(attempt));
    attempt += 1;
  };
  const watchSilence = () => timer.schedule(reconnectLater, SILENCE_LIMIT_MS);
  const closed = (code: number) =>
    code === REALTIME_CLOSE.sessionEnded ? drop('signed-out') : reconnectLater();

  function connect() {
    if (attempt === 0) onStatus('connecting');
    socket = createSocket(position.url(url));
    listen(socket, { watchSilence, receive: position.receive, closed });
  }

  return { start: connect, stop: () => drop('stopped') };
}
