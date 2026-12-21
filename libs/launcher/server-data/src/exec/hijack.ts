import type { Socket } from 'bun';
import type { Clock, Timer } from '@taube-bot/platform/server-kit';
import { err, ok } from '@taube-bot/shared/contracts';
import { DOCKER_API_VERSION, failureOf, type DockerResult } from '../http/docker-http';
import { createAsyncQueue, type AsyncQueue } from '../stream/async-queue';
import { createDemuxer, type ExecChunk } from './demux';
import { parseHttpHead, upgradeRequest } from './http-head';
import { createSocketWriter, type SocketWriter } from './socket-writer';

const SWITCHING_PROTOCOLS = 101;
const OK = 200;

/** A started exec on a hijacked connection: output in, stdin out. */
export interface ExecStream {
  /** Ends when the process ends and Docker closes the connection, or on overflow. */
  readonly output: AsyncIterable<ExecChunk>;
  write(data: string): Promise<void>;
  /** Sends end-of-file on stdin; output keeps flowing. */
  closeStdin(): Promise<void>;
  /** Drops the connection; the process keeps running in the container. */
  detach(): void;
  /** Whether the output ended because the caller read too slowly. */
  overflowed(): boolean;
}

export interface ExecStartOptions {
  readonly socketPath: string;
  readonly execId: string;
  readonly tty: boolean;
  readonly clock: Clock;
  /** How long Docker may take to answer the start request. */
  readonly headTimeoutMs: number;
  /** Output bytes held for a slow reader before the exec is dropped. */
  readonly maxBufferedBytes: number;
}

interface Connection {
  readonly writer: SocketWriter;
  readonly headTimer: Timer;
}

type Settle = (result: DockerResult<ExecStream>) => void;

interface Receiver {
  readonly toChunks: (bytes: Uint8Array) => void;
  readonly queue: AsyncQueue<ExecChunk>;
  readonly overflowed: () => boolean;
  readonly settle: Settle;
}

function streamFor(socket: Socket<Connection>, receiver: Receiver): ExecStream {
  const { writer } = socket.data;
  return {
    output: receiver.queue,
    write: (data: string) => writer.write(data),
    async closeStdin() {
      await writer.write('');
      socket.shutdown();
    },
    detach: () => socket.end(),
    overflowed: receiver.overflowed,
  };
}

/** Reads the HTTP head of Docker's answer, then hands every byte to `toChunks`. */
function createReceiver(receiver: Receiver) {
  let received = new Uint8Array(0);
  let streaming = false;
  return (socket: Socket<Connection>, bytes: Uint8Array): void => {
    if (streaming) {
      receiver.toChunks(bytes);
      return;
    }
    received = Buffer.concat([received, bytes]);
    const head = parseHttpHead(received);
    if (head === undefined) return;
    socket.data.headTimer.cancel();
    if (head.status !== SWITCHING_PROTOCOLS && head.status !== OK) {
      receiver.settle(err(failureOf(head.status)));
      socket.end();
      return;
    }
    streaming = true;
    receiver.settle(ok(streamFor(socket, receiver)));
    if (head.rest.length > 0) receiver.toChunks(head.rest);
  };
}

/** The output queue; overflow closes the connection, so Docker stops sending. */
function outputQueue(options: ExecStartOptions, onOverflow: () => void) {
  return createAsyncQueue<ExecChunk>({
    maxSize: options.maxBufferedBytes,
    sizeOf: (chunk) => chunk.data.length,
    onOverflow,
  });
}

interface SocketHandlers {
  readonly onOpen: (socket: Socket<Connection>) => void;
  readonly receive: (socket: Socket<Connection>, bytes: Uint8Array) => void;
  /** Runs when the connection closes or fails. */
  readonly fail: (socket: Socket<Connection>) => void;
}

/** Opens the socket, sends the upgrade request and arms the head timeout. */
async function connectToDocker(
  options: ExecStartOptions,
  request: ReturnType<typeof upgradeRequest>,
  handlers: SocketHandlers,
): Promise<boolean> {
  try {
    await Bun.connect<Connection>({
      unix: options.socketPath,
      socket: {
        open(socket) {
          handlers.onOpen(socket);
          socket.data = {
            writer: createSocketWriter(socket),
            headTimer: options.clock.setTimer(() => socket.end(), options.headTimeoutMs),
          };
          void socket.data.writer.write(request);
        },
        data: handlers.receive,
        drain: (socket) => socket.data.writer.drain(),
        close: handlers.fail,
        error: handlers.fail,
      },
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * `POST /exec/{id}/start` with `Connection: Upgrade`: Docker answers `101` and the
 * connection carries stdin one way and the output the other (Engine API,
 * "Hijacking"). Without a TTY the output is multiplexed; with a TTY it is raw.
 */
export async function startExec(options: ExecStartOptions): Promise<DockerResult<ExecStream>> {
  let settle: Settle = () => undefined;
  const result = new Promise<DockerResult<ExecStream>>((resolve) => (settle = resolve));
  let isOverflowed = false;
  let close: () => void = () => undefined;
  const queue = outputQueue(options, () => {
    isOverflowed = true;
    close();
  });
  const toChunks = options.tty
    ? (data: Uint8Array) => queue.push({ stream: 'stdout', data })
    : createDemuxer((chunk) => queue.push(chunk));
  const receive = createReceiver({ toChunks, queue, overflowed: () => isOverflowed, settle });
  const request = upgradeRequest(`/${DOCKER_API_VERSION}/exec/${options.execId}/start`, {
    Detach: false,
    Tty: options.tty,
  });
  // Ends the output and, before Docker's head arrived, the start with a failure.
  const fail = (socket: Socket<Connection>): void => {
    socket.data.writer.closed();
    socket.data.headTimer.cancel();
    queue.end();
    settle(err('failed'));
  };
  const connected = await connectToDocker(options, request, {
    onOpen: (socket) => (close = () => socket.end()),
    receive,
    fail,
  });
  return connected ? result : err('failed');
}
