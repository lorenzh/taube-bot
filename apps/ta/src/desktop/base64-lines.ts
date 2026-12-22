// Framing of the desktop exec: after `READY`, each direction carries raw RFB bytes as
// base64 lines of at most 12000 characters, ended by LF.

export const MAX_LINE_CHARS = 12_000;
/** 9000 bytes are exactly 12000 base64 characters. */
const BYTES_PER_LINE = (MAX_LINE_CHARS / 4) * 3;
const LF = 10;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

export class FrameError extends Error {
  override readonly name = 'FrameError';
}

export function encodeLines(data: Uint8Array): string {
  let out = '';
  for (let offset = 0; offset < data.byteLength; offset += BYTES_PER_LINE) {
    out += `${Buffer.from(data.subarray(offset, offset + BYTES_PER_LINE)).toString('base64')}\n`;
  }
  return out;
}

const withoutCr = (line: string): string => (line.endsWith('\r') ? line.slice(0, -1) : line);

function decode(line: string): Uint8Array | undefined {
  if (line === '') return undefined;
  if (!BASE64.test(line)) throw new FrameError('input line is not base64');
  return new Uint8Array(Buffer.from(line, 'base64'));
}

export interface LineDecoder {
  /** Raw bytes of every complete line in `chunk`; throws `FrameError`. */
  push(chunk: Uint8Array): Uint8Array[];
}

export function createLineDecoder(): LineDecoder {
  let pending = '';
  return {
    push(chunk) {
      const out: Uint8Array[] = [];
      let start = 0;
      for (let index = chunk.indexOf(LF); index !== -1; index = chunk.indexOf(LF, start)) {
        const line = withoutCr(
          pending + Buffer.from(chunk.subarray(start, index)).toString('latin1'),
        );
        pending = '';
        if (line.length > MAX_LINE_CHARS) throw new FrameError('input line too long');
        const data = decode(line);
        if (data) out.push(data);
        start = index + 1;
      }
      pending += Buffer.from(chunk.subarray(start)).toString('latin1');
      if (withoutCr(pending).length > MAX_LINE_CHARS) throw new FrameError('input line too long');
      return out;
    },
  };
}
