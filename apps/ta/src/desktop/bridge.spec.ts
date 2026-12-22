import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { runBridge, type BridgeDeps } from './bridge';

const enc = new TextEncoder();
const HANDSHAKE = Buffer.from([...enc.encode('RFB 003.008\n'), 1, 1]);
const KEY = Buffer.from([4, 1, 0, 0, 0, 0, 0, 0x61]);
const UPDATE = Buffer.from([3, 1, 0, 0, 0, 0, 5, 0, 3, 32]);
const line = (bytes: Buffer) => `${bytes.toString('base64')}\n`;

let dir: string;
let server: Server;
let received: Buffer;
let peer: Socket | undefined;

const until = async (check: () => boolean) => {
  for (let tries = 0; tries < 200 && !check(); tries++) await Bun.sleep(10);
  expect(check()).toBe(true);
};

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'bridge-'));
  received = Buffer.alloc(0);
  peer = undefined;
  server = createServer((socket) => {
    peer = socket;
    socket.on('data', (data) => (received = Buffer.concat([received, data])));
  });
  await new Promise<void>((resolve) => server.listen(join(dir, 'vnc.sock'), resolve));
});

afterEach(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

function start(mode: 'view' | 'control', overrides: Partial<BridgeDeps> = {}) {
  const input = new PassThrough();
  const output = new PassThrough();
  const errors = new PassThrough();
  const events: string[] = [];
  let text = '';
  output.on('data', (data: Buffer) => (text += data.toString()));
  const exit = runBridge(mode, {
    input,
    output,
    errors,
    socketPath: join(dir, 'vnc.sock'),
    rawMode: async () => void events.push('raw'),
    ensureDesktop: async () => void events.push('ensure'),
    ...overrides,
  });
  return { input, exit, events, text: () => text };
}

describe('runBridge', () => {
  it('sets raw mode, then writes READY before any data, then frames server bytes as base64 lines', async () => {
    const bridge = start('view');
    await until(() => peer !== undefined && bridge.text().startsWith('READY\n'));
    expect(bridge.events).toEqual(['raw', 'ensure']);
    peer?.write('RFB 003.008\n');
    await until(() => bridge.text() === `READY\n${line(Buffer.from('RFB 003.008\n'))}`);
    bridge.input.end();
    expect(await bridge.exit).toBe(0);
  });

  it('announces its mode to the hub and drops input events in view mode', async () => {
    const bridge = start('view');
    await until(() => bridge.text().startsWith('READY\n'));
    bridge.input.write(line(Buffer.concat([HANDSHAKE, KEY, UPDATE])));
    await until(
      () => received.byteLength === 'view\n'.length + HANDSHAKE.byteLength + UPDATE.byteLength,
    );
    expect(received).toEqual(Buffer.concat([Buffer.from('view\n'), HANDSHAKE, UPDATE]));
    bridge.input.end();
    await bridge.exit;
  });

  it('forwards input events in control mode', async () => {
    const bridge = start('control');
    await until(() => bridge.text().startsWith('READY\n'));
    bridge.input.write(line(Buffer.concat([HANDSHAKE, KEY])));
    await until(
      () => received.byteLength === 'control\n'.length + HANDSHAKE.byteLength + KEY.byteLength,
    );
    expect(received.subarray(0, 8).toString()).toBe('control\n');
    bridge.input.end();
    await bridge.exit;
  });

  it('ends with 1 and closes the VNC connection on a protocol violation', async () => {
    const bridge = start('control');
    await until(() => bridge.text().startsWith('READY\n'));
    bridge.input.write(line(Buffer.concat([HANDSHAKE, Buffer.from([99])])));
    expect(await bridge.exit).toBe(1);
    await until(() => peer?.destroyed === true || peer?.readableEnded === true);
  });

  it('ends with 1 on an input line over 12000 characters', async () => {
    const bridge = start('view');
    await until(() => bridge.text().startsWith('READY\n'));
    bridge.input.write('A'.repeat(12_004));
    expect(await bridge.exit).toBe(1);
  });

  it('ends with 0 when the desktop closes the connection', async () => {
    const bridge = start('view');
    await until(() => peer !== undefined && bridge.text().startsWith('READY\n'));
    peer?.destroy();
    expect(await bridge.exit).toBe(0);
  });

  it('never writes READY when the desktop cannot start', async () => {
    const bridge = start('view', {
      ensureDesktop: () => Promise.reject(new Error('desktop.user-switch-failed')),
    });
    expect(await bridge.exit).toBe(1);
    expect(bridge.text()).toBe('');
  });
});
