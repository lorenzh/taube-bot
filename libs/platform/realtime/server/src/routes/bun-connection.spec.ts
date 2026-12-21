import { describe, expect, it } from 'bun:test';
import { bunConnection, type BunSocket } from './bun-connection';
import { BACKPRESSURE_LIMIT_BYTES } from './websocket-handler';

/** Bun's `send` answers the bytes sent, -1 when they wait (backpressure) or 0 when dropped. */
function socket(sendResult: number, buffered = 0) {
  const calls: string[] = [];
  const raw: BunSocket = {
    send: () => sendResult,
    getBufferedAmount: () => buffered,
    close: () => calls.push('close'),
    terminate: () => calls.push('terminate'),
  };
  return { connection: bunConnection(raw, () => Promise.resolve(true)), calls };
}

describe('Bun connection', () => {
  it('§11.5: a sent message is accepted', () => {
    expect(socket(42).connection.send('{}')).toBe(true);
  });

  it('§11.5: a message waiting under the backpressure limit is accepted', () => {
    expect(socket(-1, BACKPRESSURE_LIMIT_BYTES).connection.send('{}')).toBe(true);
  });

  it('§11.5: a message waiting over the backpressure limit is not', () => {
    expect(socket(-1, BACKPRESSURE_LIMIT_BYTES + 1).connection.send('{}')).toBe(false);
  });

  it('§11.5: a dropped message is not', () => {
    expect(socket(0).connection.send('{}')).toBe(false);
  });

  it('§11.5: terminate ends the socket without a close handshake', () => {
    const { connection, calls } = socket(0);

    connection.terminate();

    expect(calls).toEqual(['terminate']);
  });
});
