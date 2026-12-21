import { describe, expect, it } from 'bun:test';
import { createEventBuffer } from './event-buffer';

/** Each synthetic message is 10 bytes, so byte limits count whole events. */
const text = (seq: number) => `event-${String(seq).padStart(4, '0')}`;

function filled(count: number, limits: { maxEvents?: number; maxBytes?: number } = {}) {
  const buffer = createEventBuffer({ maxEvents: 10, maxBytes: 1_000, ...limits });
  for (let seq = 1; seq <= count; seq += 1) buffer.append(seq, text(seq));
  return buffer;
}

describe('event buffer', () => {
  it('§11.5: returns the events after lastSeq', () => {
    expect(filled(5).since(3)).toEqual([text(4), text(5)]);
  });

  it('§11.5: returns nothing new when the client has the latest event', () => {
    expect(filled(5).since(5)).toEqual([]);
  });

  it('§11.5: keeps only the latest events and asks for a resync when lastSeq is older', () => {
    const buffer = filled(6, { maxEvents: 3 });

    expect(buffer.since(3)).toEqual([text(4), text(5), text(6)]);
    expect(buffer.since(2)).toBeUndefined();
  });

  it('§11.5: keeps only as many bytes as allowed', () => {
    const buffer = filled(6, { maxBytes: 30 });

    expect(buffer.since(3)).toEqual([text(4), text(5), text(6)]);
    expect(buffer.since(2)).toBeUndefined();
  });

  it('§11.5: asks for a resync when lastSeq is ahead of the stream', () => {
    expect(filled(2).since(7)).toBeUndefined();
  });
});
