import { afterEach, beforeEach, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { callComputer } from './client';

let dir: string;
let path: string;
let server: Server;
let reply: (socket: Socket, request: string) => void;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'computer-'));
  path = join(dir, 'computer.sock');
  server = createServer((socket) => {
    socket.on('error', () => socket.destroy());
    let data = '';
    socket.on('data', (part) => {
      data += part.toString();
      if (data.includes('\n')) reply(socket, data);
    });
  });
  await new Promise<void>((resolve) => server.listen(path, resolve));
});

afterEach(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

const move = { action: 'move', x: 30, y: 20 } as const;
it('sends one flat request and accepts only the success byte for input', async () => {
  let received = '';
  reply = (socket, data) => {
    received = data;
    socket.end(Buffer.from([0]));
  };
  expect(await callComputer(path, move)).toEqual({ error: null });
  expect(received).toBe(JSON.stringify(move) + '\n');
  reply = (socket) => socket.end(Buffer.from([0, 5]));
  expect((await callComputer(path, move)).error).toBeTruthy();
});
it('returns a PNG as an MCP image and refuses truncated screen data', async () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  reply = (socket) => {
    socket.write(Buffer.from([0]));
    socket.end(png);
  };
  expect(await callComputer(path, { action: 'screenshot' })).toEqual({
    error: null,
    image: { mimeType: 'image/png', data: png.toString('base64') },
  });
  reply = (socket) => socket.end(Buffer.concat([Buffer.from([0]), png.subarray(0, -1)]));
  expect((await callComputer(path, { action: 'screenshot' })).error).toBeTruthy();
});
it('signals takeover and bounds a silent, oversized or unavailable peer', async () => {
  reply = (socket) => socket.end(Buffer.from([1]));
  expect((await callComputer(path, move)).error).toBe('desktop.manual-control');
  reply = () => undefined;
  expect((await callComputer(path, move, 50)).error).toBeTruthy();
  reply = (socket) => socket.end(Buffer.alloc(10 * 1024 * 1024 + 2));
  expect((await callComputer(path, { action: 'screenshot' })).error).toBeTruthy();
  expect((await callComputer(path + '.missing', move)).error).toBeTruthy();
});
