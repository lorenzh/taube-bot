import type { ChildProcess } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import type { Geometry } from './args';
import { spawnChild } from './children';
import { createNulSplitter, nulFrame } from './nul-frames';
import { chromiumArgv } from './processes';

/** Screenshots of a large page are a few MiB of base64; anything far beyond is a fault. */
const BROWSER_FRAME_MAX_BYTES = 64 * 1024 * 1024;

export interface BrowserProcess {
  readonly child: ChildProcess;
  send(frame: string): void;
}

/** Chromium with CDP on fd 3 (commands in) and fd 4 (answers and events out). */
export function startBrowser(
  geometry: Geometry,
  env: Record<string, string>,
  log: number,
  onFrame: (frame: string) => void,
): BrowserProcess {
  const child = spawnChild(chromiumArgv(geometry), env, ['ignore', log, log, 'pipe', 'pipe']);
  const commands = child.stdio[3] as Writable;
  const answers = child.stdio[4] as Readable;
  const split = createNulSplitter(BROWSER_FRAME_MAX_BYTES);
  answers.on('data', (data: Buffer) => {
    try {
      split(data).forEach(onFrame);
    } catch {
      child.kill('SIGKILL');
    }
  });
  commands.on('error', () => undefined);
  return { child, send: (frame) => void commands.write(nulFrame(frame)) };
}
