import type { EventMessage } from '@taube-bot/platform/realtime/contracts';

/** The latest events of a stream, for clients that reconnect (spec §11.5). */
export interface EventBuffer {
  append(event: EventMessage): void;
  /** Sequence number of the latest event, 0 before the first. */
  latestSeq(): number;
  /**
   * Events after `lastSeq`, oldest first; `undefined` when some of them already left the
   * buffer or `lastSeq` is ahead of the stream, so the client must resync.
   */
  since(lastSeq: number): EventMessage[] | undefined;
}

export function createEventBuffer(capacity: number): EventBuffer {
  const events: EventMessage[] = [];
  let latest = 0;
  return {
    append(event) {
      events.push(event);
      if (events.length > capacity) events.shift();
      latest = event.seq;
    },
    latestSeq: () => latest,
    since(lastSeq) {
      const oldest = events[0]?.seq ?? latest + 1;
      if (lastSeq > latest || lastSeq < oldest - 1) return undefined;
      return events.filter(({ seq }) => seq > lastSeq);
    },
  };
}
