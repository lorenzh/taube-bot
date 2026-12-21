import { describe, expect, it } from 'bun:test';
import type { EventMessage } from '@taube-bot/platform/realtime/contracts';
import { createEventBuffer } from './event-buffer';

const event = (seq: number): EventMessage => ({
  kind: 'event',
  seq,
  type: 'note.added',
  payload: {},
});

function filled(capacity: number, count: number) {
  const buffer = createEventBuffer(capacity);
  for (let seq = 1; seq <= count; seq += 1) buffer.append(event(seq));
  return buffer;
}

describe('event buffer', () => {
  it('§11.5: returns the events after lastSeq', () => {
    const buffer = filled(10, 5);

    expect(buffer.since(3)?.map(({ seq }) => seq)).toEqual([4, 5]);
  });

  it('§11.5: returns nothing new when the client has the latest event', () => {
    expect(filled(10, 5).since(5)).toEqual([]);
  });

  it('§11.5: keeps only the latest events and asks for a resync when lastSeq is older', () => {
    const buffer = filled(3, 6);

    expect(buffer.since(3)?.map(({ seq }) => seq)).toEqual([4, 5, 6]);
    expect(buffer.since(2)).toBeUndefined();
  });

  it('§11.5: asks for a resync when lastSeq is ahead of the stream', () => {
    expect(filled(10, 2).since(7)).toBeUndefined();
  });
});
