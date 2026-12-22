import { test, expect } from 'bun:test';
import { liveWire } from './wire';

test('RFB traffic waits for the private bridge handshake and survives split lines', () => {
  const received: Uint8Array[] = [];
  const wire = liveWire(true, (data) => {
    if (typeof data !== 'string') received.push(data);
  });
  wire.feed('REA');
  expect(wire.ready()).toBeFalse();
  wire.feed('DY\r\nAP');
  wire.feed('8=\n');
  expect(wire.ready()).toBeTrue();
  expect([...Buffer.concat(received)]).toEqual([0, 255]);
  expect(wire.encode(new Uint8Array([0, 255]).buffer)).toBe('AP8=\n');
  expect(() => wire.feed('!!\n')).toThrow();
  expect(() => wire.feed('x'.repeat(100000))).toThrow();
});
test('resize frames cannot be forged via pasted shell input', () => {
  const wire = liveWire(false, () => undefined);
  expect(wire.encode('resize 100 35\n')).not.toContain('resize');
  expect(wire.encode(new Uint8Array([0, 100, 0, 35]).buffer)).toBe('resize 100 35\n');
  expect(() => wire.encode(new ArrayBuffer(8))).toThrow();
});
