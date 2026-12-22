import { createConnection, type Socket } from 'node:net';
import type { Readable, Writable } from 'node:stream';
import { createLineDecoder, encodeLines } from './base64-lines';
import { VNC_HELLO } from './desktop.constants';
import { createClientFilter, type RfbMode } from './rfb-filter';

// The exec the server starts: `taube-live desktop <mode> <WxH> <idle>` with a TTY. Raw
// mode and no echo first, then `READY\n`, then base64 lines both ways. Nothing else is
// written after READY; a protocol violation ends the exec with 1.

export interface BridgeDeps {
  readonly input: Readable;
  readonly output: Writable;
  /** Only before READY: on a TTY stderr shares the stream with stdout. */
  readonly errors: Writable;
  readonly socketPath: string;
  rawMode(): Promise<void>;
  ensureDesktop(): Promise<void>;
}

function connect(path: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(path);
    socket.once('connect', () => {
      socket.off('error', reject);
      resolve(socket);
    });
    socket.once('error', reject);
  });
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function open(mode: RfbMode, deps: BridgeDeps): Promise<Socket | undefined> {
  try {
    await deps.rawMode();
    await deps.ensureDesktop();
    const socket = await connect(deps.socketPath);
    socket.write(VNC_HELLO[mode]);
    return socket;
  } catch (error) {
    deps.errors.write(`taube-live: ${messageOf(error)}\n`);
    return undefined;
  }
}

function relay(mode: RfbMode, socket: Socket, deps: BridgeDeps): Promise<number> {
  const { input, output } = deps;
  const decoder = createLineDecoder();
  const filter = createClientFilter(mode);
  return new Promise((resolve) => {
    let done = false;
    const finish = (code: number) => {
      if (done) return;
      done = true;
      socket.destroy();
      input.pause();
      resolve(code);
    };
    input.on('data', (chunk: Buffer) => {
      try {
        const parts = decoder.push(chunk).flatMap((part) => filter.push(part));
        let writable = true;
        for (const part of parts) if (!socket.write(part)) writable = false;
        if (!writable) {
          input.pause();
          socket.once('drain', () => input.resume());
        }
      } catch {
        finish(1);
      }
    });
    input.on('end', () => finish(0));
    input.on('error', () => finish(1));
    socket.on('data', (data: Buffer) => {
      if (output.write(encodeLines(data))) return;
      socket.pause();
      output.once('drain', () => socket.resume());
    });
    socket.on('error', () => finish(1));
    socket.on('close', () => finish(0));
  });
}

export async function runBridge(mode: RfbMode, deps: BridgeDeps): Promise<number> {
  const socket = await open(mode, deps);
  if (!socket) return 1;
  deps.output.write('READY\n');
  return relay(mode, socket, deps);
}
