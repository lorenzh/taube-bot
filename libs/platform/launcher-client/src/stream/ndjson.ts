interface ChunkReader {
  read(): Promise<{ readonly done: boolean; readonly value?: Uint8Array | undefined }>;
}

/** Longest line accepted, in characters. The launcher's frames hold one output chunk each, far below this. */
export const MAX_LINE_LENGTH = 1024 * 1024;

/** A line that grows past `MAX_LINE_LENGTH` without a newline: a broken or hostile launcher. */
export class LineTooLongError extends Error {}

async function* readLines(reader: ChunkReader): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let pending = '';
  for (;;) {
    const { done, value } = await reader.read();
    pending += decoder.decode(value, { stream: !done });
    const parts = pending.split('\n');
    pending = parts.pop() ?? '';
    if ([...parts, pending].some((line) => line.length > MAX_LINE_LENGTH)) {
      throw new LineTooLongError();
    }
    for (const part of parts) {
      if (part.trim() !== '') yield part;
    }
    if (done) break;
  }
  if (pending.trim() !== '') yield pending;
}

/**
 * The non-blank lines of an NDJSON body. A chunk may cut a line, or a multi-byte
 * character, anywhere. A last line without a newline is handed on too, so a body
 * cut off in the middle of a line fails to parse instead of vanishing. When the
 * iteration ends early or a read fails, the connection is closed. A line longer
 * than `MAX_LINE_LENGTH` throws `LineTooLongError`, so a launcher that never sends a
 * newline cannot fill the memory.
 */
export async function* ndjsonLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  try {
    yield* readLines(reader);
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
