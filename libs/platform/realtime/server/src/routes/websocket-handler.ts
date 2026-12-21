import { websocket } from '@hono/bun';

/** Clients send nothing but pongs; a larger message closes the socket with 1009. */
export const INBOUND_MESSAGE_LIMIT_BYTES = 1024;

/** Unsent bytes a socket may hold before it counts as a slow client and is dropped. */
export const BACKPRESSURE_LIMIT_BYTES = 1024 * 1024;

/** Pass as `websocket` to `Bun.serve`: Hono's handler with the limits of spec §11.5. */
export const realtimeWebSocketHandler = {
  ...websocket,
  maxPayloadLength: INBOUND_MESSAGE_LIMIT_BYTES,
  backpressureLimit: BACKPRESSURE_LIMIT_BYTES,
  closeOnBackpressureLimit: true,
};
