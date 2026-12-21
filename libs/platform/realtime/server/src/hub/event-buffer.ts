/** Limits of the catch-up buffer; the oldest events leave it first. */
export interface EventBufferLimits {
  readonly maxEvents: number;
  /** UTF-8 bytes of the encoded messages together. */
  readonly maxBytes: number;
}

/** The latest encoded event messages of a stream, for clients that reconnect (spec §11.5). */
export interface EventBuffer {
  append(seq: number, text: string): void;
  /** Sequence number of the latest event, 0 before the first. */
  latestSeq(): number;
  /**
   * Messages after `lastSeq`, oldest first; `undefined` when some of them already left the
   * buffer or `lastSeq` is ahead of the stream, so the client must resync.
   */
  since(lastSeq: number): string[] | undefined;
}

interface Entry {
  readonly seq: number;
  readonly text: string;
  readonly bytes: number;
}

export function createEventBuffer({ maxEvents, maxBytes }: EventBufferLimits): EventBuffer {
  const entries: Entry[] = [];
  let bytes = 0;
  let latest = 0;
  return {
    append(seq, text) {
      const entry = { seq, text, bytes: Buffer.byteLength(text) };
      entries.push(entry);
      bytes += entry.bytes;
      latest = seq;
      while (entries.length > maxEvents || bytes > maxBytes) bytes -= entries.shift()?.bytes ?? 0;
    },
    latestSeq: () => latest,
    since(lastSeq) {
      const oldest = entries[0]?.seq ?? latest + 1;
      if (lastSeq > latest || lastSeq < oldest - 1) return undefined;
      return entries.filter(({ seq }) => seq > lastSeq).map(({ text }) => text);
    },
  };
}
