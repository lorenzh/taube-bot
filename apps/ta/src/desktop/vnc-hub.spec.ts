import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { createConnection, createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startVncHub, type VncHub } from './vnc-hub';

let dir: string;
let xvnc: Server;
let upstream: Buffer[];
let hub: VncHub;
let control: boolean[];
let drain: Promise<void> | undefined;

const until = async (check: () => boolean) => {
  for (let tries = 0; tries < 200 && !check(); tries++) await Bun.sleep(10);
  expect(check()).toBe(true);
};

function connect(hello: string): Promise<Socket> {
  return new Promise((resolve) => {
    const socket = createConnection(join(dir, 'vnc.sock'), () => {
      socket.write(hello);
      resolve(socket);
    });
  });
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'vnc-hub-'));
  upstream = [];
  control = [];
  drain = undefined;
  xvnc = createServer((socket) => {
    socket.write('RFB 003.008\n');
    socket.on('data', (data) => upstream.push(data));
  });
  await new Promise<void>((resolve) => xvnc.listen(join(dir, 'xvnc.sock'), resolve));
  hub = await startVncHub({
    path: join(dir, 'vnc.sock'),
    upstream: join(dir, 'xvnc.sock'),
    beforeControl: () => drain,
    onControl: (held) => control.push(held),
  });
});

afterEach(() => {
  hub.close();
  xvnc.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('startVncHub', () => {
  it('reserves control immediately but waits for pending input before connecting', async () => {
    const ready = Promise.withResolvers<void>();
    drain = ready.promise;
    const controller = await connect('control\nRFB 003.008\n');
    await until(() => control.length === 1);
    expect(upstream).toHaveLength(0);
    ready.resolve();
    await until(() => upstream.length > 0);
    controller.destroy();
    await until(() => control.length === 2);
    expect(control).toEqual([true, false]);
  });
  it('pipes a viewer to Xvnc after its hello line and counts it', async () => {
    const viewer = await connect('view\nRFB 003.008\n');
    const seen: Buffer[] = [];
    viewer.on('data', (data) => seen.push(data));
    await until(() => Buffer.concat(upstream).toString() === 'RFB 003.008\n');
    await until(() => Buffer.concat(seen).toString() === 'RFB 003.008\n');
    expect(hub.connections()).toEqual({ viewers: 1, controllers: 0 });
    viewer.destroy();
    await until(() => hub.connections().viewers === 0);
    expect(control).toEqual([]);
  });

  it('holds control while a controller is connected and releases it when the last one leaves', async () => {
    const [first, second] = [await connect('control\n'), await connect('control\n')];
    await until(() => hub.connections().controllers === 2);
    first.destroy();
    await Bun.sleep(50);
    expect(control).toEqual([true]);
    second.destroy();
    await until(() => control.length === 2);
    expect(control).toEqual([true, false]);
  });

  it('releases control when the bridge process is killed with SIGKILL', async () => {
    const script = `const s=require('node:net').createConnection(${JSON.stringify(join(dir, 'vnc.sock'))},()=>s.write('control\\n'));setInterval(()=>{},1000)`;
    const child = Bun.spawn(['bun', '-e', script], { stdio: ['ignore', 'ignore', 'inherit'] });
    await until(() => control.at(-1) === true);
    child.kill('SIGKILL');
    await child.exited;
    await until(() => control.at(-1) === false);
  });

  it('drops a connection with an unknown or missing hello', async () => {
    const stranger = await connect('admin\n');
    const closed = new Promise((resolve) => stranger.on('close', resolve));
    await closed;
    expect(upstream).toEqual([]);
    expect(hub.connections()).toEqual({ viewers: 0, controllers: 0 });
  });
});
