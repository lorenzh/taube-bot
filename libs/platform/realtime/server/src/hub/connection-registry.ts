import type { Logger } from '@taube-bot/platform/server-kit';
import { createConnectionLimits } from './connection-limits';
import type { RealtimeConnection } from './realtime-hub';

/** The open connections of the hub with the sessions they belong to. */
export function createConnectionRegistry(options: {
  readonly perSession: number;
  readonly total: number;
  readonly logger: Logger;
}) {
  const places = createConnectionLimits(options);
  const connections = new Map<RealtimeConnection, string>();
  const forget = (connection: RealtimeConnection) => {
    const sessionId = connections.get(connection);
    if (sessionId === undefined) return;
    connections.delete(connection);
    places.give(sessionId);
  };
  return {
    /** Takes a place; `add` or `release` must follow. */
    reserve: (sessionId: string) => places.take(sessionId),
    release: (sessionId: string) => places.give(sessionId),
    add: (connection: RealtimeConnection, sessionId: string) =>
      connections.set(connection, sessionId),
    list: () => [...connections.keys()],
    forget,
    /** A client that cannot take a message is dropped; it reconnects and catches up. */
    deliver(connection: RealtimeConnection, text: string) {
      if (!connections.has(connection) || connection.send(text)) return;
      forget(connection);
      connection.terminate();
      options.logger.warn('realtime client too slow', {});
    },
    end(connection: RealtimeConnection, code: number, reason: string) {
      forget(connection);
      connection.close(code, reason);
    },
  };
}
