import { afterEach, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCdpRelay } from './cdp-relay';
import { startCdpServer } from './cdp-server';

const dir = mkdtempSync(join(tmpdir(), 'cdp-server-'));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('serves the relay on a 0660 UNIX socket with NUL-terminated frames', async () => {
  const browser: string[] = [];
  const relay = createCdpRelay({
    toBrowser: (frame) => void browser.push(frame),
    viewers: () => 0,
  });
  const path = join(dir, 'cdp.sock');
  const server = await startCdpServer(path, () => relay);
  expect(statSync(path).mode & 0o777).toBe(0o660);

  const socket = createConnection(path);
  let received = '';
  socket.on('data', (data) => (received += data.toString()));
  await new Promise((resolve) => socket.once('connect', resolve));
  socket.write('{"id":1,"method":"Page.reload"}\0');
  for (let tries = 0; tries < 100 && browser.length === 0; tries++) await Bun.sleep(10);

  expect(received).toBe('{"method":"TaubeLive.ready","params":{"control":false}}\0');
  expect(JSON.parse(browser[0] ?? '')).toMatchObject({ method: 'Page.reload' });
  socket.destroy();
  for (let tries = 0; tries < 100 && relay.clients() > 0; tries++) await Bun.sleep(10);
  expect(relay.clients()).toBe(0);
  server.close();
});
