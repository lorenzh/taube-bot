import { controlKey, sizeFrame, nextTab } from './terminal-keys';

describe('live terminal', () => {
  it('encodes a single control chord and preserves pasted text', () => {
    expect(controlKey('c')).toBe('\x03');
    expect(controlKey('D')).toBe('\x04');
    expect(controlKey('ab')).toBe('ab');
  });
  it('packs a wide terminal size in network order', () => {
    expect([...sizeFrame(320, 35)]).toEqual([1, 64, 0, 35]);
  });
  it('reuses closed tabs and limits open sessions', () => {
    expect(nextTab([1, 3])).toBe(2);
    expect(nextTab([1, 2, 3, 4])).toBeUndefined();
  });
});
