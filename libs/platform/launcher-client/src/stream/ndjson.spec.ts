import { describe, expect, it } from 'bun:test';
import { LineTooLongError, MAX_LINE_LENGTH, ndjsonLines } from './ndjson';

function body(...chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

async function collect(stream: ReadableStream<Uint8Array>): Promise<string[]> {
  const all: string[] = [];
  for await (const line of ndjsonLines(stream)) all.push(line);
  return all;
}

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('ndjsonLines', () => {
  it('§8.1: splits lines that a chunk cuts anywhere and skips blank lines', async () => {
    const lines = await collect(body(bytes('{"a":'), bytes('1}\n\n{"b"'), bytes(':2}\n{"c":3}\n')));

    expect(lines).toEqual(['{"a":1}', '{"b":2}', '{"c":3}']);
  });

  it('§8.1: keeps a multi-byte character that a chunk cuts in two', async () => {
    const all = bytes('"日"\n');

    expect(await collect(body(all.slice(0, 2), all.slice(2)))).toEqual(['"日"']);
  });

  it('§8.1: hands on a last line that has no newline, so truncation shows up as a parse error', async () => {
    expect(await collect(body(bytes('{"a":1}\n{"b":')))).toEqual(['{"a":1}', '{"b":']);
  });

  it('§8.1: a line that never ends is refused once it passes the limit', async () => {
    const chunk = bytes('x'.repeat(MAX_LINE_LENGTH / 2 + 1));

    await expect(collect(body(chunk, chunk))).rejects.toBeInstanceOf(LineTooLongError);
  });

  it('§8.1: many short lines in one large chunk are no long line', async () => {
    const all = Array.from({ length: 2 * MAX_LINE_LENGTH }, () => '{}').join('\n');

    expect(await collect(body(bytes(all)))).toHaveLength(2 * MAX_LINE_LENGTH);
  });
});
