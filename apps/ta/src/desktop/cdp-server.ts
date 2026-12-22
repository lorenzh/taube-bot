import { chmodSync, rmSync } from 'node:fs';
import { createServer, type Socket } from 'node:net';
import type { CdpRelay, RelayClient } from './cdp-relay';
import { createNulSplitter, FrameTooLarge, nulFrame } from './nul-frames';
import { SOCKET_MODE } from './vnc-hub';

/** Commands of `ta browser` are small; answers (screenshots) come from the browser side. */
const CLIENT_FRAME_MAX_BYTES = 1024 * 1024;

export interface CdpServer {
  /** Ends every client, e.g. after a browser restart made their sessions invalid. */
  dropClients(): void;
  close(): void;
}

export async function startCdpServer(path: string, relay: () => CdpRelay): Promise<CdpServer> {
  const sockets = new Set<Socket>();

  function accept(socket: Socket): void {
    const client: RelayClient = {
      send: (frame) => void socket.write(nulFrame(frame)),
      close: () => socket.destroy(),
    };
    const current = relay();
    const split = createNulSplitter(CLIENT_FRAME_MAX_BYTES);
    sockets.add(socket);
    current.connect(client);
    socket.on('data', (data: Buffer) => {
      try {
        for (const frame of split(data)) current.fromClient(client, frame);
      } catch (error) {
        if (error instanceof FrameTooLarge) socket.destroy();
        else throw error;
      }
    });
    socket.on('error', () => socket.destroy());
    socket.on('close', () => {
      sockets.delete(socket);
      current.disconnect(client);
    });
  }

  rmSync(path, { force: true });
  const server = createServer(accept);
  await new Promise<void>((resolve) => server.listen(path, resolve));
  chmodSync(path, SOCKET_MODE);
  return {
    dropClients: () => sockets.forEach((socket) => socket.destroy()),
    close() {
      server.close();
      sockets.forEach((socket) => socket.destroy());
    },
  };
}
