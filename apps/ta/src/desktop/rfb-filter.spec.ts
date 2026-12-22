import { describe, expect, it } from 'bun:test';
import { createClientFilter, RfbViolation, type RfbMode } from './rfb-filter';

const enc = new TextEncoder();
const HANDSHAKE = [...enc.encode('RFB 003.008\n'), 1, 0];
const u16 = (value: number) => [(value >> 8) & 0xff, value & 0xff];
const s32 = (value: number) => {
  const view = new DataView(new ArrayBuffer(4));
  view.setInt32(0, value);
  return [...new Uint8Array(view.buffer)];
};

const KEY = [4, 1, 0, 0, ...s32(0x61)];
const POINTER = [5, 1, ...u16(10), ...u16(20)];
const UPDATE_REQUEST = [3, 1, ...u16(0), ...u16(0), ...u16(1280), ...u16(800)];
const PIXEL_FORMAT = [0, 0, 0, 0, ...new Array<number>(16).fill(7)];
const CUT_TEXT = [6, 0, 0, 0, ...s32(5), ...enc.encode('hello')];
const EXTENDED_CUT_TEXT = [6, 0, 0, 0, ...s32(-4), 0, 0, 0, 1];
const QEMU_KEY = [255, 0, ...u16(1), ...s32(0x61), ...s32(30)];
const DESKTOP_SIZE = [251, 0, ...u16(1920), ...u16(1080), 1, 0, ...new Array<number>(16).fill(0)];
const FENCE = [248, 0, 0, 0, ...s32(1), 2, 9, 9];
const CONTINUOUS = [150, 1, ...u16(0), ...u16(0), ...u16(1280), ...u16(800)];
const EXTENDED_CLIPBOARD = 0xc0a1e5ce | 0;
const encodings = (...list: number[]) => [2, 0, ...u16(list.length), ...list.flatMap(s32)];

function run(mode: RfbMode, ...chunks: number[][]): number[] {
  const filter = createClientFilter(mode);
  return chunks.flatMap((chunk) =>
    filter.push(Uint8Array.from(chunk)).flatMap((part) => [...part]),
  );
}

describe('createClientFilter', () => {
  it('passes the RFB 3.8 handshake with security None and forces a shared session', () => {
    const exclusive = [...enc.encode('RFB 003.008\n'), 1, 0];
    expect(run('view', exclusive)).toEqual([...enc.encode('RFB 003.008\n'), 1, 1]);
  });

  it('reassembles messages split across chunks', () => {
    const bytes = [...HANDSHAKE, ...UPDATE_REQUEST, ...KEY];
    const chunks = bytes.map((byte) => [byte]);
    expect(run('control', ...chunks)).toEqual([
      ...enc.encode('RFB 003.008\n'),
      1,
      1,
      ...UPDATE_REQUEST,
      ...KEY,
    ]);
  });

  it('view mode drops key, pointer and QEMU key events but keeps update requests', () => {
    const out = run('view', HANDSHAKE, KEY, POINTER, QEMU_KEY, UPDATE_REQUEST, PIXEL_FORMAT);
    expect(out.slice(14)).toEqual([...UPDATE_REQUEST, ...PIXEL_FORMAT]);
  });

  it('control mode forwards key, pointer and QEMU key events', () => {
    const out = run('control', HANDSHAKE, KEY, POINTER, QEMU_KEY);
    expect(out.slice(14)).toEqual([...KEY, ...POINTER, ...QEMU_KEY]);
  });

  it.each(['view', 'control'] as const)('%s mode never forwards clipboard text', (mode) => {
    const out = run(mode, HANDSHAKE, CUT_TEXT, EXTENDED_CUT_TEXT, UPDATE_REQUEST);
    expect(out.slice(14)).toEqual(UPDATE_REQUEST);
  });

  it.each(['view', 'control'] as const)('%s mode drops desktop resizes', (mode) => {
    expect(run(mode, HANDSHAKE, DESKTOP_SIZE).slice(14)).toEqual([]);
  });

  it('removes the extended clipboard and xvp pseudo-encodings from SetEncodings', () => {
    const out = run('control', HANDSHAKE, encodings(7, EXTENDED_CLIPBOARD, -309, -308, 0));
    expect(out.slice(14)).toEqual(encodings(7, -308, 0));
  });

  it('forwards fences and continuous updates', () => {
    expect(run('view', HANDSHAKE, FENCE, CONTINUOUS).slice(14)).toEqual([...FENCE, ...CONTINUOUS]);
  });

  it.each([
    ['an old protocol version', [...enc.encode('RFB 003.003\n')]],
    ['a security type other than None', [...enc.encode('RFB 003.008\n'), 2]],
    ['an unknown message type', [...HANDSHAKE, 99]],
    ['an unknown QEMU subtype', [...HANDSHAKE, 255, 1, 0, 0]],
    ['an oversized clipboard message', [...HANDSHAKE, 6, 0, 0, 0, ...s32(2 * 1024 * 1024)]],
    ['an oversized fence', [...HANDSHAKE, 248, 0, 0, 0, ...s32(0), 65]],
  ])('fails closed on %s', (_name, bytes) => {
    expect(() => run('control', bytes)).toThrow(RfbViolation);
  });

  it('keeps failing after a violation', () => {
    const filter = createClientFilter('view');
    expect(() => filter.push(Uint8Array.from([...HANDSHAKE, 99]))).toThrow(RfbViolation);
    expect(() => filter.push(Uint8Array.from(UPDATE_REQUEST))).toThrow(RfbViolation);
  });
});
