import type { RealtimeConnection } from '../hub/realtime-hub';
import { BACKPRESSURE_LIMIT_BYTES } from './websocket-handler';

/** The part of Bun's `ServerWebSocket` a connection uses. */
export interface BunSocket {
  /** Bytes sent, -1 when the message waits behind unsent data, 0 when it was dropped. */
  send(text: string): number;
  getBufferedAmount(): number;
  close(code: number, reason: string): void;
  terminate(): void;
}

/**
 * Hono's `WSContext.send` hides Bun's result, so the connection talks to the raw socket:
 * a dropped message or too much unsent data makes the hub drop the client (spec §11.5).
 */
export function bunConnection(
  raw: BunSocket,
  isSignedIn: () => Promise<boolean>,
): RealtimeConnection {
  return {
    send: (text) => raw.send(text) !== 0 && raw.getBufferedAmount() <= BACKPRESSURE_LIMIT_BYTES,
    close: (code, reason) => raw.close(code, reason),
    terminate: () => raw.terminate(),
    isSignedIn,
  };
}
