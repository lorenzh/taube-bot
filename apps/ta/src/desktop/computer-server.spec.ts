import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startComputerServer } from './computer-server';

function call(path: string, input: string) {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    const socket = createConnection(path, () => socket.write(input + '\n'));
    socket.on('data', (data) => chunks.push(data));
    socket.on('end', () => resolve(Buffer.concat(chunks)));
    socket.on('error', reject);
  });
}

test('the supervisor checks permission and control on every action and discards an interrupted capture', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'computer-'));
  const path = join(dir, 'test.sock');
  let enabled = true;
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<Buffer>();
  let calls = 0;
  const server = await startComputerServer(
    path,
    () => enabled,
    () => {
      calls++;
      started.resolve();
      return finish.promise;
    },
  );
  const shot = '{"action":"screenshot"}';
  try {
    expect((await call(path, '{"action":"exec"}'))[0]).toBe(2);
    expect((await call(path, 'x'.repeat(4100)))[0]).toBe(2);
    const pending = call(path, shot);
    await started.promise;
    expect((await call(path, shot))[0]).toBe(2);
    server.setControl(true);
    finish.resolve(Buffer.from('private'));
    expect(await pending).toEqual(Buffer.from([1]));
    expect((await call(path, shot))[0]).toBe(1);
    server.setControl(false);
    enabled = false;
    expect((await call(path, shot))[0]).toBe(2);
    expect(calls).toBe(1);
    enabled = true;
    expect((await call(path, shot)).subarray(1).toString()).toBe('private');
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
