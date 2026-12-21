import { describe, expect, it } from 'bun:test';
import { muxFrame } from '../testing/fake-docker-engine';
import { createDemuxer, type ExecChunk } from './demux';

const text = (chunks: ExecChunk[]) =>
  chunks.map(({ stream, data }) => `${stream}:${new TextDecoder().decode(data)}`);

describe('createDemuxer', () => {
  it('§2.2: keeps stdout and stderr apart when frames arrive split across reads', () => {
    const chunks: ExecChunk[] = [];
    const push = createDemuxer((chunk) => chunks.push(chunk));
    const bytes = Buffer.concat([muxFrame(1, 'setup ok\n'), muxFrame(2, 'warning\n')]);

    push(bytes.subarray(0, 5));
    push(bytes.subarray(5, 20));
    push(bytes.subarray(20));

    expect(text(chunks)).toEqual(['stdout:setup ok\n', 'stderr:warning\n']);
  });
});
