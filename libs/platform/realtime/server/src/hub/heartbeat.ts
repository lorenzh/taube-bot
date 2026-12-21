import {
  HEARTBEAT_INTERVAL_MS,
  REALTIME_CLOSE,
  REALTIME_ERROR,
  type ServerMessage,
} from '@taube-bot/platform/realtime/contracts';
import type { Clock, Logger, Timer } from '@taube-bot/platform/server-kit';
import type { RealtimeConnection } from './realtime-hub';

export interface HeartbeatOptions {
  readonly clock: Clock;
  readonly logger: Logger;
  /** The hub's open connections; a connection whose session ended is removed. */
  readonly connections: Set<RealtimeConnection>;
}

const HEARTBEAT = JSON.stringify({ kind: 'heartbeat' } satisfies ServerMessage);

/**
 * Spec §11.5: every 30 s each connection gets a heartbeat, so the client notices a dead
 * connection, and its session is checked again, so a sign-out closes it within 30 s.
 */
async function beat(connection: RealtimeConnection, { logger, connections }: HeartbeatOptions) {
  try {
    if (await connection.isSignedIn()) {
      connection.send(HEARTBEAT);
      return;
    }
    connections.delete(connection);
    connection.close(REALTIME_CLOSE.sessionEnded, REALTIME_ERROR.sessionEnded);
  } catch (error) {
    // The session store failed (e.g. the database is busy); keep the connection until the next beat.
    logger.error('realtime session check failed', { error });
  }
}

export function startHeartbeat(options: HeartbeatOptions): { stop(): void } {
  let timer: Timer | undefined;
  const schedule = () => {
    timer = options.clock.setTimer(() => {
      [...options.connections].forEach((connection) => void beat(connection, options));
      schedule();
    }, HEARTBEAT_INTERVAL_MS);
  };
  schedule();
  return { stop: () => timer?.cancel() };
}
