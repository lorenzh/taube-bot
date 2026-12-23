import { createConnection } from 'node:net';
import { MANUAL_CONTROL } from '../desktop/desktop.constants';
import type { ComputerRequest } from './schema';

const MAX_REPLY = 10 * 1024 * 1024;
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const IEND = Buffer.from('0000000049454e44ae426082', 'hex');
const failed = { error: 'desktop.computer-failed' };

function decode(frame: Buffer, screenshot: boolean) {
  if (frame[0] === 1) return { error: MANUAL_CONTROL };
  if (frame[0] !== 0) return failed;
  if (!screenshot) return frame.length === 1 ? { error: null } : failed;
  const png = frame.subarray(1);
  if (!png.subarray(0, PNG.length).equals(PNG) || !png.subarray(-IEND.length).equals(IEND))
    return failed;
  return { error: null, image: { mimeType: 'image/png', data: png.toString('base64') } };
}

// Never retry an input action. A lost reply does not mean the click was lost.
export function callComputer(
  path: string,
  request: ComputerRequest,
  timeoutMs = 8000,
): Promise<ReturnType<typeof decode>> {
  return new Promise((resolve) => {
    const socket = createConnection(path);
    const chunks: Buffer[] = [];
    const screenshot = request.action === 'screenshot';
    let size = 0;
    const finish = (result: ReturnType<typeof decode>) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(result);
    };
    const fail = () => finish(failed);
    const timer = setTimeout(fail, timeoutMs);
    socket.once('connect', () => socket.write(JSON.stringify(request) + '\n'));
    socket.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > (screenshot ? MAX_REPLY : 1)) return fail();
      chunks.push(chunk);
    });
    socket.once('end', () => finish(decode(Buffer.concat(chunks), screenshot)));
    socket.once('error', fail);
    socket.once('close', fail);
  });
}
