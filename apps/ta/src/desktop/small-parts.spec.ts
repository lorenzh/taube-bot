import { describe, expect, it } from 'bun:test';
import { createIdleTimer } from './idle';
import { createNulSplitter, FrameTooLarge } from './nul-frames';
import { xauthorityFile } from './xauth';

const enc = new TextEncoder();

describe('createNulSplitter', () => {
  it('splits NUL-terminated frames across chunks', () => {
    const split = createNulSplitter(100);
    expect(split(enc.encode('{"a":1}\0{"b"'))).toEqual(['{"a":1}']);
    expect(split(enc.encode(':2}\0'))).toEqual(['{"b":2}']);
  });

  it('keeps multi-byte characters split across chunks intact', () => {
    const split = createNulSplitter(100);
    const bytes = enc.encode('"ü"\0');
    expect([...split(bytes.subarray(0, 2)), ...split(bytes.subarray(2))]).toEqual(['"ü"']);
  });

  it('fails once a frame grows past its limit', () => {
    const split = createNulSplitter(4);
    expect(() => split(enc.encode('12345'))).toThrow(FrameTooLarge);
  });
});

describe('createIdleTimer', () => {
  it('fires only after the idle time without connections', () => {
    let now = 0;
    const timer = createIdleTimer({ idleMs: 600_000, now: () => now });
    now = 599_999;
    expect(timer.expired(0)).toBe(false);
    now = 600_000;
    expect(timer.expired(0)).toBe(true);
  });

  it('never fires while a connection is open, and restarts when the last one closes', () => {
    let now = 0;
    const timer = createIdleTimer({ idleMs: 1000, now: () => now });
    now = 5000;
    expect(timer.expired(1)).toBe(false);
    now = 5500;
    expect(timer.expired(0)).toBe(false);
    now = 6500;
    expect(timer.expired(0)).toBe(true);
  });
});

describe('xauthorityFile', () => {
  it('writes one FamilyWild MIT-MAGIC-COOKIE-1 entry for the display', () => {
    const cookie = Uint8Array.from({ length: 16 }, (_, index) => index);
    const file = xauthorityFile('1', cookie);
    const view = new DataView(file.buffer);
    expect(view.getUint16(0)).toBe(0xffff);
    expect(view.getUint16(2)).toBe(0);
    expect(view.getUint16(4)).toBe(1);
    expect(String.fromCharCode(file[6] ?? 0)).toBe('1');
    expect(view.getUint16(7)).toBe(18);
    expect(new TextDecoder().decode(file.subarray(9, 27))).toBe('MIT-MAGIC-COOKIE-1');
    expect(view.getUint16(27)).toBe(16);
    expect([...file.subarray(29)]).toEqual([...cookie]);
  });
});
