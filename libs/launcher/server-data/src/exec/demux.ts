/** A piece of exec output; with a TTY everything is `stdout`. */
export interface ExecChunk {
  readonly stream: 'stdout' | 'stderr';
  readonly data: Uint8Array;
}

const HEADER_BYTES = 8;
const STDERR = 2;

/**
 * Parses Docker's multiplexed stream (exec without TTY): frames of an 8-byte
 * header `[type, 0, 0, 0, size as uint32 big endian]` and `size` bytes of
 * payload; type 1 is stdout, 2 stderr. A frame may span several chunks.
 */
export function createDemuxer(emit: (chunk: ExecChunk) => void): (bytes: Uint8Array) => void {
  let buffer: Uint8Array = new Uint8Array(0);
  return (bytes) => {
    buffer = Buffer.concat([buffer, bytes]);
    while (buffer.length >= HEADER_BYTES) {
      const size = new DataView(buffer.buffer, buffer.byteOffset).getUint32(4);
      if (buffer.length < HEADER_BYTES + size) {
        return;
      }
      const stream = buffer[0] === STDERR ? 'stderr' : 'stdout';
      emit({ stream, data: buffer.slice(HEADER_BYTES, HEADER_BYTES + size) });
      buffer = buffer.subarray(HEADER_BYTES + size);
    }
  };
}
