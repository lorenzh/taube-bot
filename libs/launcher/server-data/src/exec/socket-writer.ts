import type { Socket } from 'bun';

/**
 * Writes to a socket in order. `Socket.write` may take only part of a chunk when
 * the buffer is full; the rest goes out on `drain`.
 */
export interface SocketWriter {
  /** Resolves once every byte written so far has left. */
  write(data: string | Uint8Array): Promise<void>;
  /** Call from the socket's `drain` handler. */
  drain(): void;
  /** The socket closed: pending data is dropped and waiting writes resolve. */
  closed(): void;
}

export function createSocketWriter(socket: Pick<Socket, 'write'>): SocketWriter {
  const pending: Uint8Array[] = [];
  let waiters: (() => void)[] = [];
  let isClosed = false;
  const settle = (): void => {
    waiters.forEach((resolve) => resolve());
    waiters = [];
  };
  const flush = (): void => {
    for (let chunk = pending[0]; chunk !== undefined && !isClosed; chunk = pending[0]) {
      const written = socket.write(chunk);
      if (written < 0) {
        isClosed = true;
      } else if (written < chunk.length) {
        pending[0] = chunk.subarray(written);
        return;
      } else {
        pending.shift();
      }
    }
    settle();
  };
  return {
    write(data) {
      if (isClosed) return Promise.resolve();
      pending.push(typeof data === 'string' ? new TextEncoder().encode(data) : data);
      const done = new Promise<void>((resolve) => waiters.push(resolve));
      if (pending.length === 1) flush();
      return done;
    },
    drain: flush,
    closed() {
      isClosed = true;
      pending.length = 0;
      settle();
    },
  };
}
