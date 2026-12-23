import { chmodSync, rmSync } from 'node:fs';
import { createConnection, createServer, type Server, type Socket } from 'node:net';
import type { RfbMode } from './rfb-filter';

// vnc.sock of the supervisor. A bridge writes `view\n` or `control\n`, then raw RFB;
// the hub pipes it to Xvnc's private socket and counts the connections. Control is held
// while one controller is connected: the kernel closes the socket of a killed bridge, so
// even SIGKILL on the exec releases it.

const HELLO_MAX_BYTES = 16;
const HELLO_TIMEOUT_MS = 5000;
export const SOCKET_MODE = 0o660;

export interface VncHubOptions {
  readonly path: string;
  readonly upstream: string;
  beforeControl?(): Promise<void> | undefined;
  onControl(held: boolean): void;
}

export interface VncHub {
  connections(): { viewers: number; controllers: number };
  close(): void;
}

function readHello(socket: Socket): Promise<{ mode: RfbMode; rest: Buffer } | undefined> {
  return new Promise((resolve) => {
    let seen = Buffer.alloc(0);
    const timer = setTimeout(() => done(undefined), HELLO_TIMEOUT_MS);
    function done(value: { mode: RfbMode; rest: Buffer } | undefined) {
      clearTimeout(timer);
      socket.off('data', onData);
      socket.off('close', onClose);
      resolve(value);
    }
    const onClose = () => done(undefined);
    function onData(data: Buffer) {
      seen = Buffer.concat([seen, data]);
      const end = seen.indexOf(10);
      if (end === -1) return seen.byteLength > HELLO_MAX_BYTES ? done(undefined) : undefined;
      const word = seen.subarray(0, end).toString('latin1');
      const mode = word === 'view' || word === 'control' ? word : undefined;
      done(mode && { mode, rest: seen.subarray(end + 1) });
    }
    socket.on('data', onData);
    socket.on('close', onClose);
  });
}

function pipeBoth(client: Socket, upstream: Socket, onEnd: () => void): void {
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    client.destroy();
    upstream.destroy();
    onEnd();
  };
  for (const socket of [client, upstream]) {
    socket.on('close', end);
    socket.on('error', end);
  }
  client.pipe(upstream);
  upstream.pipe(client);
}

export async function startVncHub(options: VncHubOptions): Promise<VncHub> {
  const counts = { view: 0, control: 0 };
  const open = new Set<Socket>();

  function track(mode: RfbMode, delta: 1 | -1): void {
    counts[mode] += delta;
    const edge = delta === 1 ? counts.control === 1 : counts.control === 0;
    if (mode === 'control' && edge) options.onControl(delta === 1);
  }

  async function accept(client: Socket): Promise<void> {
    open.add(client);
    client.on('close', () => open.delete(client));
    client.on('error', () => client.destroy());
    const hello = await readHello(client);
    if (!hello || client.destroyed) return void client.destroy();
    track(hello.mode, 1);
    if (hello.mode === 'control') {
      await options.beforeControl?.();
      if (client.destroyed) return track(hello.mode, -1);
    }
    const upstream = createConnection(options.upstream);
    open.add(upstream);
    upstream.on('close', () => open.delete(upstream));
    if (hello.rest.byteLength > 0) upstream.write(hello.rest);
    pipeBoth(client, upstream, () => track(hello.mode, -1));
  }

  rmSync(options.path, { force: true });
  const server: Server = createServer((client) => void accept(client));
  await new Promise<void>((resolve) => server.listen(options.path, resolve));
  chmodSync(options.path, SOCKET_MODE);
  return {
    connections: () => ({ viewers: counts.view, controllers: counts.control }),
    close() {
      server.close();
      for (const socket of open) socket.destroy();
    },
  };
}
