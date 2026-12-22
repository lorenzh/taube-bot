import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BrowserError, connectCdp } from './cdp-client';

let dir: string;
let server: Server;
let onFrame: (socket: Socket, frame: { id: number; method: string }) => void;
let greeting: string | undefined;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'cdp-client-'));
  greeting = '{"method":"TaubeLive.ready","params":{"control":false}}';
  onFrame = (socket, frame) =>
    socket.write(`${JSON.stringify({ id: frame.id, result: { echo: frame.method } })}\0`);
  server = createServer((socket) => {
    if (greeting) socket.write(`${greeting}\0`);
    socket.on('data', (data) => {
      for (const part of data.toString().split('\0').filter(Boolean))
        onFrame(socket, JSON.parse(part));
    });
  });
  await new Promise<void>((resolve) => server.listen(join(dir, 'cdp.sock'), resolve));
});

afterEach(() => {
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

const open = (readyTimeoutMs = 1000) =>
  connectCdp(join(dir, 'cdp.sock'), { readyTimeoutMs, callTimeoutMs: 500 });

describe('connectCdp', () => {
  it('waits for the relay greeting, then matches answers to calls', async () => {
    const cdp = await open();
    expect(await cdp.call('Page.reload')).toEqual({ echo: 'Page.reload' });
    expect(await cdp.call('Page.stopLoading', {}, 'S1')).toEqual({ echo: 'Page.stopLoading' });
    cdp.close();
  });

  it('fails with desktop.manual-control when the owner holds control at connect time', async () => {
    greeting = '{"method":"TaubeLive.ready","params":{"control":true}}';
    await expect(open()).rejects.toMatchObject({ code: 'desktop.manual-control' });
  });

  it('maps the relay refusal during a takeover to desktop.manual-control', async () => {
    onFrame = (socket, frame) =>
      socket.write(
        `${JSON.stringify({ id: frame.id, error: { code: -32001, message: 'desktop.manual-control' } })}\0`,
      );
    const cdp = await open();
    const failure = await cdp.call('Input.dispatchMouseEvent').catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(BrowserError);
    expect(failure).toMatchObject({ code: 'desktop.manual-control' });
    cdp.close();
  });

  it('reports desktop.busy when another client keeps the relay', async () => {
    greeting = undefined;
    await expect(open(50)).rejects.toMatchObject({ code: 'desktop.busy' });
  });

  it('fails a call that gets no answer in time', async () => {
    onFrame = () => undefined;
    const cdp = await open();
    await expect(cdp.call('Page.reload')).rejects.toMatchObject({ code: 'browser.timeout' });
    cdp.close();
  });

  it('fails pending calls when the desktop goes away', async () => {
    onFrame = (socket) => socket.destroy();
    const cdp = await open();
    await expect(cdp.call('Page.reload')).rejects.toMatchObject({ code: 'desktop.closed' });
  });
});
