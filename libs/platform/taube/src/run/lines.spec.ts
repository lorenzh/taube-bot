import type { ExecClientFrame } from '@taube-bot/platform/launcher-client';
import { describe, expect, it } from 'bun:test';
import { MAX_LINE_CHARS, stdoutLines, type LineItem } from './lines';

async function* frames(...items: ExecClientFrame[]): AsyncGenerator<ExecClientFrame> {
  for (const item of items) yield item;
}

async function collect(items: AsyncIterable<LineItem>): Promise<LineItem[]> {
  const all: LineItem[] = [];
  for await (const item of items) all.push(item);
  return all;
}

const out = (data: string): ExecClientFrame => ({ type: 'output', stream: 'stdout', data });
const exit = (exitCode: number): ExecClientFrame => ({ type: 'exit', exitCode });

describe('stdoutLines', () => {
  it('§9.4: joins a line that arrives in several output frames', async () => {
    const items = await collect(
      stdoutLines(frames(out('{"a":'), out('1}\n{"b"'), out(':2}\n'), exit(0))),
    );

    expect(items).toEqual([
      { type: 'line', text: '{"a":1}' },
      { type: 'line', text: '{"b":2}' },
      { type: 'exit', exitCode: 0, stderr: '' },
    ]);
  });

  it('§9.4: hands on a last line that has no newline', async () => {
    const items = await collect(stdoutLines(frames(out('{"a":1}\n{"b":'), exit(0))));

    expect(items.slice(0, 2)).toEqual([
      { type: 'line', text: '{"a":1}' },
      { type: 'line', text: '{"b":' },
    ]);
  });

  it('§10.2: keeps stderr apart from the lines and reports it with the exit code', async () => {
    const items = await collect(
      stdoutLines(frames({ type: 'output', stream: 'stderr', data: 'taube: no\n' }, exit(1))),
    );

    expect(items).toEqual([{ type: 'exit', exitCode: 1, stderr: 'taube: no\n' }]);
  });

  it('§8.1: ends with the launcher error when the connection breaks', async () => {
    const items = await collect(
      stdoutLines(frames(out('{"a":1}\n'), { type: 'error', code: 'launcher-client.unreachable' })),
    );

    expect(items.at(-1)).toEqual({ type: 'error', code: 'launcher-client.unreachable' });
  });

  it('§10.2: skips blank lines', async () => {
    const items = await collect(stdoutLines(frames(out('\n\n{"a":1}\n\n'), exit(0))));

    expect(items.filter((item) => item.type === 'line')).toHaveLength(1);
  });

  it('§10.2: a line over the cap ends the iteration, and later frames are not read', async () => {
    let read = 0;
    async function* endless(): AsyncGenerator<ExecClientFrame> {
      for (;;) {
        read += 1;
        yield out('x'.repeat(MAX_LINE_CHARS / 2));
      }
    }

    const items = await collect(stdoutLines(endless()));

    expect(items).toEqual([{ type: 'too-long' }]);
    expect(read).toBe(3);
  });

  it('§10.2: many long lines are fine as long as each one ends', async () => {
    const line = `${'x'.repeat(MAX_LINE_CHARS / 2)}\n`;
    const items = await collect(stdoutLines(frames(out(line), out(line), out(line), exit(0))));

    expect(items.map((item) => item.type)).toEqual(['line', 'line', 'line', 'exit']);
  });
});
