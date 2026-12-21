import type { Socket } from 'bun';
import { err, ok } from '@taube-bot/shared/contracts';
import { DOCKER_API_VERSION, failureOf, type DockerResult } from '../http/docker-http';
import { createAsyncQueue } from '../stream/async-queue';
import { createDemuxer, type ExecChunk } from './demux';
import { parseHttpHead, upgradeRequest } from './http-head';
import { createSocketWriter, type SocketWriter } from './socket-writer';

const SWITCHING_PROTOCOLS = 101;
const OK = 200;

/** A started exec on a hijacked connection: output in, stdin out. */
export interface ExecStream {
  /** Ends when the process ends and Docker closes the connection. */
  readonly output: AsyncIterable<ExecChunk>;
  write(data: string): Promise<void>;
  /** Sends end-of-file on stdin; output keeps flowing. */
  closeStdin(): Promise<void>;
  /** Drops the connection; the process keeps running in the container. */
  detach(): void;
}

function streamFor(
  socket: Socket<SocketWriter>,
  writer: SocketWriter,
  output: AsyncIterable<ExecChunk>,
) {
  return {
    output,
    write: (data: string) => writer.write(data),
    async closeStdin() {
      await writer.write('');
      socket.shutdown();
    },
    detach: () => socket.end(),
  } satisfies ExecStream;
}

/** Reads the HTTP head of Docker's answer, then hands every byte to `toChunks`. */
function createReceiver(
  toChunks: (bytes: Uint8Array) => void,
  output: AsyncIterable<ExecChunk>,
  settle: (result: DockerResult<ExecStream>) => void,
) {
  let received = new Uint8Array(0);
  let streaming = false;
  return (socket: Socket<SocketWriter>, writer: SocketWriter, bytes: Uint8Array): void => {
    if (streaming) {
      toChunks(bytes);
      return;
    }
    received = Buffer.concat([received, bytes]);
    const head = parseHttpHead(received);
    if (head === undefined) return;
    if (head.status !== SWITCHING_PROTOCOLS && head.status !== OK) {
      settle(err(failureOf(head.status)));
      socket.end();
      return;
    }
    streaming = true;
    settle(ok(streamFor(socket, writer, output)));
    if (head.rest.length > 0) toChunks(head.rest);
  };
}

/**
 * `POST /exec/{id}/start` with `Connection: Upgrade`: Docker answers `101` and the
 * connection carries stdin one way and the output the other (Engine API,
 * "Hijacking"). Without a TTY the output is multiplexed; with a TTY it is raw.
 */
export async function startExec(
  socketPath: string,
  execId: string,
  tty: boolean,
): Promise<DockerResult<ExecStream>> {
  const queue = createAsyncQueue<ExecChunk>();
  const toChunks = tty
    ? (data: Uint8Array) => queue.push({ stream: 'stdout', data })
    : createDemuxer((chunk) => queue.push(chunk));
  let settle: (result: DockerResult<ExecStream>) => void = () => undefined;
  const result = new Promise<DockerResult<ExecStream>>((resolve) => (settle = resolve));
  const receive = createReceiver(toChunks, queue, (outcome) => settle(outcome));
  const request = upgradeRequest(`/${DOCKER_API_VERSION}/exec/${execId}/start`, {
    Detach: false,
    Tty: tty,
  });
  try {
    await Bun.connect<SocketWriter>({
      unix: socketPath,
      socket: {
        open(socket) {
          socket.data = createSocketWriter(socket);
          void socket.data.write(request);
        },
        data: (socket, bytes) => receive(socket, socket.data, bytes),
        drain: (socket) => socket.data.drain(),
        close(socket) {
          socket.data.closed();
          queue.end();
          // Docker closed before its head arrived; after a head this does nothing.
          settle(err('failed'));
        },
      },
    });
  } catch {
    return err('failed');
  }
  return result;
}
