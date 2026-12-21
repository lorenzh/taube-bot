import {
  HEARTBEAT_INTERVAL_MS,
  REALTIME_CLOSE,
  REALTIME_ERROR,
  type ServerMessage,
} from '@taube-bot/platform/realtime/contracts';
import type { Clock, Logger, Timer } from '@taube-bot/platform/server-kit';
import type { RealtimeConnection } from './realtime-hub';

/**
 * One failed session check is accepted (e.g. a busy database); a second one in a row
 * closes the connection, so a broken session store never keeps sockets open unchecked.
 */
export const MAX_FAILED_SESSION_CHECKS = 2;

/** A session check that has not answered after 10 s counts as failed. */
export const SESSION_CHECK_TIMEOUT_MS = 10_000;

/** The session check, failed by the clock after `SESSION_CHECK_TIMEOUT_MS`. */
function checkWithTimeout(connection: RealtimeConnection, clock: Clock): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const timer = clock.setTimer(
      () => reject(new Error('session check timed out')),
      SESSION_CHECK_TIMEOUT_MS,
    );
    connection
      .isSignedIn()
      .then(resolve, reject)
      .finally(() => timer.cancel());
  });
}

export interface HeartbeatOptions {
  readonly clock: Clock;
  readonly logger: Logger;
  /** The hub's open connections at this moment. */
  readonly connections: () => readonly RealtimeConnection[];
  /** Sends through the hub, which drops a client that cannot take the message. */
  readonly deliver: (connection: RealtimeConnection, text: string) => void;
  /** Removes the connection from the hub and closes it. */
  readonly end: (connection: RealtimeConnection, code: number, reason: string) => void;
}

const HEARTBEAT = JSON.stringify({ kind: 'heartbeat' } satisfies ServerMessage);

/**
 * Spec §11.5: every 30 s each connection's session is checked again, so a sign-out closes
 * it within 30 s, and a valid one gets a heartbeat, so the client notices a dead connection.
 */
export function startHeartbeat(options: HeartbeatOptions): { stop(): void } {
  const { clock, logger, connections, deliver, end } = options;
  const failures = new WeakMap<RealtimeConnection, number>();
  const failed = (connection: RealtimeConnection, error: unknown) => {
    const count = (failures.get(connection) ?? 0) + 1;
    failures.set(connection, count);
    logger.error('realtime session check failed', { error, count });
    if (count < MAX_FAILED_SESSION_CHECKS) return;
    end(connection, REALTIME_CLOSE.sessionCheckFailed, REALTIME_ERROR.sessionCheckFailed);
  };
  const beat = async (connection: RealtimeConnection) => {
    try {
      const signedIn = await checkWithTimeout(connection, clock);
      failures.delete(connection);
      if (!signedIn) end(connection, REALTIME_CLOSE.sessionEnded, REALTIME_ERROR.sessionEnded);
      else deliver(connection, HEARTBEAT);
    } catch (error) {
      failed(connection, error);
    }
  };
  let timer: Timer | undefined;
  const schedule = () => {
    timer = clock.setTimer(() => {
      connections().forEach((connection) => void beat(connection));
      schedule();
    }, HEARTBEAT_INTERVAL_MS);
  };
  schedule();
  return { stop: () => timer?.cancel() };
}
