import { chmodSync, rmSync } from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import { parseComputerRequest } from '../computer/schema';
import { withParentDeath } from './processes';
import { SOCKET_MODE } from './vnc-hub';

type Driver = (request: ReturnType<typeof parseComputerRequest>) => Promise<Buffer>;
const MAX_REQUEST = 4096;

// Only the unprivileged supervisor has the display cookie. Never pass tool data via argv.
export function computerDriver(env: Record<string, string>): Driver {
  return async (request) => {
    const child = Bun.spawn(withParentDeath(['/usr/local/bin/taube-computer']), {
      env,
      stdin: new Blob([JSON.stringify(request)]),
      stdout: 'pipe',
      stderr: 'ignore',
      timeout: 3000,
      killSignal: 'SIGKILL',
    });
    const output = await new Response(child.stdout).arrayBuffer();
    if ((await child.exited) !== 0) throw Error('desktop.action-failed');
    return Buffer.from(output);
  };
}

function readOne(socket: Socket, run: (input: string) => Promise<void>) {
  let bytes = Buffer.alloc(0);
  socket.setTimeout(5000, () => socket.destroy());
  function receive(data: Buffer) {
    bytes = Buffer.concat([bytes, data]);
    if (bytes.length <= MAX_REQUEST && !bytes.includes(10)) return;
    socket.off('data', receive);
    if (bytes.length > MAX_REQUEST || bytes.indexOf(10) !== bytes.length - 1) {
      socket.end(Buffer.from([2]));
      return;
    }
    void run(bytes.toString());
  }
  socket.on('data', receive);
}

async function act(socket: Socket, input: string, driver: Driver, access: () => number) {
  try {
    const result = await driver(parseComputerRequest(JSON.parse(input)));
    const code = access();
    if (code) socket.end(Buffer.from([code]));
    else socket.end(Buffer.concat([Buffer.from([0]), result]));
  } catch {
    socket.end(Buffer.from([2]));
  }
}

// One action at a time, never queue input across a takeover. A controller waits for
// the current bounded key sequence to release its keys before the RFB handshake.
export async function startComputerServer(path: string, enabled: () => boolean, driver: Driver) {
  let held = false;
  let epoch = 0;
  let active: Promise<void> | undefined;
  let used = false;
  const clients = new Set<Socket>();
  const server = createServer((socket) => {
    socket.on('error', () => socket.destroy());
    if (clients.size >= 8) return void socket.destroy();
    clients.add(socket);
    const generation = epoch;
    socket.on('close', () => clients.delete(socket));
    readOne(socket, async (input) => {
      if (held || generation !== epoch) return void socket.end(Buffer.from([1]));
      if (active || !enabled()) return void socket.end(Buffer.from([2]));
      used = true;
      active = act(socket, input, driver, () => (generation !== epoch ? 1 : enabled() ? 0 : 2));
      await active;
      active = undefined;
    });
  });
  await listen(server, path);
  return {
    setControl(value: boolean) {
      held = value;
      epoch++;
    },
    drain: () => active,
    activity() {
      const busy = used || !!active;
      used = false;
      return Number(busy);
    },
    close() {
      epoch++;
      server.close();
      clients.forEach((socket) => socket.destroy());
    },
  };
}

async function listen(server: Server, path: string) {
  rmSync(path, { force: true });
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(path, resolve));
  chmodSync(path, SOCKET_MODE);
}
