import { OUTPUT_MODE, type OutputMode, type VaultRunFrame } from '@taube-bot/vault/contracts';
import { createStreamMasker, type StreamMasker } from './masker';

type Stream = 'stdout' | 'stderr';
type OutputFrame = Extract<VaultRunFrame, { type: 'output' }>;

/** What the agent gets of the program's output (spec §5.3 step 5). */
export interface OutputGate {
  /** The frames to pass on for one chunk of the program's output; often none. */
  accept(stream: Stream, data: string): OutputFrame[];
  /** The masked rest of both streams once the program ended. */
  end(): OutputFrame[];
  /** Whether output was dropped at the cap. */
  truncated(): boolean;
}

const NOTHING: OutputGate = { accept: () => [], end: () => [], truncated: () => false };

/**
 * The longest prefix of `text` that fits in `bytes` UTF-8 bytes. A streaming decoder holds
 * back a character cut in half instead of turning it into a replacement character.
 */
function prefixWithin(text: string, bytes: number): string {
  const head = Buffer.from(text, 'utf8').subarray(0, bytes);
  return new TextDecoder().decode(head, { stream: true });
}

/** Counts the bytes passed on; past `maxBytes` the output is cut and the rest dropped. */
function createCap(maxBytes: number) {
  let sent = 0;
  let cut = false;
  return {
    take(text: string): string {
      if (cut) return '';
      const bytes = Buffer.byteLength(text, 'utf8');
      if (sent + bytes <= maxBytes) {
        sent += bytes;
        return text;
      }
      cut = true;
      return prefixWithin(text, maxBytes - sent);
    },
    isCut: () => cut,
  };
}

/**
 * Masks stdout and stderr each with its own sliding window, then caps the total. The cap
 * counts masked text, so it never cuts a value in half before the masker has seen all of it.
 * Output mode `exit-code-only` drops all output (E69).
 */
export function createOutputGate(options: {
  readonly mode: OutputMode;
  readonly values: readonly string[];
  readonly maxBytes: number;
}): OutputGate {
  if (options.mode === OUTPUT_MODE.exitCodeOnly) return NOTHING;
  const maskers: Record<Stream, StreamMasker> = {
    stdout: createStreamMasker(options.values),
    stderr: createStreamMasker(options.values),
  };
  const cap = createCap(options.maxBytes);
  const frame = (stream: Stream, text: string): OutputFrame[] => {
    const data = cap.take(text);
    return data === '' ? [] : [{ type: 'output', stream, data }];
  };
  return {
    accept: (stream, data) => (cap.isCut() ? [] : frame(stream, maskers[stream].push(data))),
    end: () => [...frame('stdout', maskers.stdout.end()), ...frame('stderr', maskers.stderr.end())],
    truncated: cap.isCut,
  };
}
