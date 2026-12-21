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

/** After this many failed connects in a row the client asks whether the session still exists. */
export const SESSION_CHECK_AFTER_FAILURES = 3;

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
  /**
   * Whether the session still exists, e.g. from `GET /api/auth/get-session`. A refused upgrade
   * looks like any lost connection to the browser, so the client asks after repeated failures.
   */
  readonly isSignedIn: () => Promise<boolean>;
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

/** The current socket and its timer; `drop` forgets both and reports the new status. */
function socketSlot(timers: RealtimeTimers, onStatus: (status: RealtimeStatus) => void) {
  const timer = singleTimer(timers);
  let socket: RealtimeSocket | undefined;
  let active = false;
  return {
    timer,
    /** Whether the client still wants a connection (not stopped or signed out). */
    isActive: () => active,
    hold(next: RealtimeSocket) {
      socket = next;
      active = true;
    },
    drop(status: RealtimeStatus) {
      active = status === 'reconnecting';
      timer.clear();
      abandon(socket);
      socket = undefined;
      onStatus(status);
    },
  };
}

interface SocketListeners {
  readonly watchSilence: () => void;
  readonly receive: (data: unknown) => void;
  readonly sessionEnded: () => void;
  readonly lost: () => void;
}

function listen(socket: RealtimeSocket, listeners: SocketListeners) {
  const { watchSilence, receive, sessionEnded, lost } = listeners;
  socket.onopen = watchSilence;
  socket.onmessage = (event) => {
    watchSilence();
    receive(event.data);
  };
  socket.onclose = (event) =>
    event.code === REALTIME_CLOSE.sessionEnded ? sessionEnded() : lost();
}

/**
 * Counts connects in a row that never got a greeting and schedules the next one with backoff.
 * Every `SESSION_CHECK_AFTER_FAILURES` failures it first asks whether the session still exists
 * (a failed check counts as yes) and signs out when it does not.
 */
function retryPolicy(options: {
  readonly isSignedIn: () => Promise<boolean>;
  readonly isActive: () => boolean;
  readonly retry: (delayMs: number) => void;
  readonly signOut: () => void;
}) {
  let failures = 0;
  const retry = () => options.retry(reconnectDelay(failures - 1));
  const checkSessionThenRetry = async () => {
    const signedIn = await options.isSignedIn().catch(() => true);
    if (!options.isActive()) return;
    if (signedIn) retry();
    else options.signOut();
  };
  return {
    isFirstAttempt: () => failures === 0,
    reset: () => (failures = 0),
    failed() {
      failures += 1;
      if (failures % SESSION_CHECK_AFTER_FAILURES === 0) void checkSessionThenRetry();
      else retry();
    },
  };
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
  const slot = socketSlot(options.timers ?? browserTimers, onStatus);
  const { timer, drop } = slot;
  const signOut = () => drop('signed-out');
  const retries = retryPolicy({
    isSignedIn: options.isSignedIn,
    isActive: slot.isActive,
    retry: (delayMs) => timer.schedule(connect, delayMs),
    signOut,
  });
  const reconnectLater = () => {
    drop('reconnecting');
    retries.failed();
  };
  const position = createStreamPosition({
    ...options,
    log: options.log ?? warn,
    onGreeting: () => {
      retries.reset();
      onStatus('open');
    },
    onGap: reconnectLater,
  });
  const watchSilence = () => timer.schedule(reconnectLater, SILENCE_LIMIT_MS);

  function connect() {
    if (retries.isFirstAttempt()) onStatus('connecting');
    const socket = createSocket(position.url(url));
    slot.hold(socket);
    const receive = position.receive;
    listen(socket, { watchSilence, receive, sessionEnded: signOut, lost: reconnectLater });
    watchSilence();
  }

  return { start: connect, stop: () => drop('stopped') };
}
