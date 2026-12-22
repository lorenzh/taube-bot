import { open } from 'node:fs/promises';

/** Everything `ta` takes from its process, so a test runs it without one. */
export interface Io {
  readonly input?: AsyncIterable<Uint8Array>;
  readonly env: Readonly<Record<string, string | undefined>>;
  fetch(url: string, init: RequestInit): Promise<Response>;
  /** The first `maxBytes` of a file, or `undefined` when it cannot be read. */
  readFile(path: string, maxBytes: number): Promise<string | undefined>;
  /** One JSON document and a line break on stdout. */
  print(text: string): void;
  /** Output of the program `ta vault run` started, as it comes. */
  write(stream: 'stdout' | 'stderr', text: string): void;
  /** The working directory, which `vault run` passes on (spec §5.3 step 1). */
  cwd(): string;
  /** Calls `listener` on SIGINT, SIGTERM or SIGHUP; returns how to stop listening. */
  onInterrupt(listener: () => void): () => void;
}

const INTERRUPTS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

function onInterrupt(listener: () => void): () => void {
  for (const signal of INTERRUPTS) process.on(signal, listener);
  return () => {
    for (const signal of INTERRUPTS) process.off(signal, listener);
  };
}

async function readHead(path: string, maxBytes: number): Promise<string | undefined> {
  try {
    const handle = await open(path, 'r');
    try {
      const buffer = Buffer.alloc(maxBytes);
      const { bytesRead } = await handle.read(buffer, 0, maxBytes, 0);
      return buffer.subarray(0, bytesRead).toString('utf8');
    } finally {
      await handle.close();
    }
  } catch {
    return undefined;
  }
}

export const processIo: Io = {
  input: process.stdin,
  env: process.env,
  fetch: (url, init) => fetch(url, init),
  readFile: readHead,
  print: (text) => process.stdout.write(`${text}\n`),
  write: (stream, text) => process[stream].write(text),
  cwd: () => process.cwd(),
  onInterrupt,
};
