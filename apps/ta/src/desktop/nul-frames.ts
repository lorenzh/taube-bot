// Chromium's `--remote-debugging-pipe` and cdp.sock carry JSON messages ended by NUL.

export class FrameTooLarge extends Error {
  override readonly name = 'FrameTooLarge';
}

/** Returns the complete frames of each chunk; throws once a frame exceeds `maxBytes`. */
export function createNulSplitter(maxBytes: number): (chunk: Uint8Array) => string[] {
  let parts: Uint8Array[] = [];
  let size = 0;
  return (chunk) => {
    const frames: string[] = [];
    let start = 0;
    for (let index = chunk.indexOf(0); index !== -1; index = chunk.indexOf(0, start)) {
      parts.push(chunk.subarray(start, index));
      frames.push(Buffer.concat(parts).toString('utf8'));
      parts = [];
      size = 0;
      start = index + 1;
    }
    const rest = chunk.subarray(start);
    size += rest.byteLength;
    if (size > maxBytes) throw new FrameTooLarge(`frame over ${maxBytes} bytes`);
    if (rest.byteLength > 0) parts.push(rest.slice());
    return frames;
  };
}

export const nulFrame = (text: string): string => `${text}\0`;
