import { describe, expect, it } from 'bun:test';
import { createLineDecoder, encodeLines, FrameError, MAX_LINE_CHARS } from './base64-lines';

const enc = new TextEncoder();
const bytes = (length: number) => Uint8Array.from({ length }, (_, index) => index % 251);

describe('encodeLines', () => {
  it('turns raw bytes into base64 lines of at most 12000 characters', () => {
    const lines = encodeLines(bytes(30_000)).split('\n').filter(Boolean);
    expect(lines.length).toBe(4);
    expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(MAX_LINE_CHARS);
    expect(Buffer.concat(lines.map((line) => Buffer.from(line, 'base64')))).toEqual(
      Buffer.from(bytes(30_000)),
    );
  });

  it('ends every line with LF and never writes CR', () => {
    const text = encodeLines(bytes(10));
    expect(text.endsWith('\n')).toBe(true);
    expect(text).not.toContain('\r');
  });
});

describe('createLineDecoder', () => {
  it('decodes lines split across chunks and ignores empty lines', () => {
    const decoder = createLineDecoder();
    const line = Buffer.from('hello world').toString('base64');
    const out = [
      ...decoder.push(enc.encode(line.slice(0, 5))),
      ...decoder.push(enc.encode(`${line.slice(5)}\n\n`)),
      ...decoder.push(enc.encode('YQ==\r\n')),
    ];
    expect(out.map((part) => Buffer.from(part).toString())).toEqual(['hello world', 'a']);
  });

  it('rejects a line longer than 12000 characters, also before its end arrives', () => {
    const decoder = createLineDecoder();
    expect(() => decoder.push(enc.encode('A'.repeat(MAX_LINE_CHARS + 1)))).toThrow(FrameError);
  });

  it('accepts a line of exactly 12000 characters', () => {
    const line = Buffer.from(bytes(9000)).toString('base64');
    expect(line.length).toBe(MAX_LINE_CHARS);
    expect(createLineDecoder().push(enc.encode(`${line}\n`))[0]?.byteLength).toBe(9000);
  });

  it.each([['not base64', 'a$b='], ['bad padding', 'abc'], ['inner padding', 'YQ==YQ==']])(
    'rejects %s',
    (_name, line) => {
      expect(() => createLineDecoder().push(enc.encode(`${line}\n`))).toThrow(FrameError);
    },
  );
});
