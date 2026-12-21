import { maskPatterns } from './mask-patterns';
import { characterBoundary } from './text-boundary';

export const MASK = '***';

/** Masks one output stream chunk by chunk (spec §5.3). */
export interface StreamMasker {
  /** The masked text that is safe to pass on; text that may start a value is held back. */
  push(chunk: string): string;
  /** The masked rest at the end of the stream. */
  end(): string;
}

interface Match {
  readonly index: number;
  readonly length: number;
}

/**
 * Finds the leftmost, then longest pattern at or after a position. Each pattern remembers
 * where it occurs next, so a long output full of matches is not searched again per pattern.
 */
function createFinder(patterns: readonly string[], text: string) {
  const next = patterns.map(() => -2);
  return (from: number): Match | undefined => {
    let best: Match | undefined;
    patterns.forEach((pattern, slot) => {
      if ((next[slot] ?? -1) < from && next[slot] !== -1) next[slot] = text.indexOf(pattern, from);
      const index = next[slot] ?? -1;
      if (index === -1) return;
      if (best === undefined || index < best.index) best = { index, length: pattern.length };
    });
    return best;
  };
}

interface Masked {
  readonly text: string;
  readonly rest: string;
}

/**
 * Replaces every match that starts before `limit`; the text from `limit` on (or from the end
 * of a match past it) stays raw for the next chunk. Patterns are sorted longest first, so a tie
 * at one position keeps the longest.
 */
function maskUpTo(patterns: readonly string[], text: string, limit: number): Masked {
  const find = createFinder(patterns, text);
  let out = '';
  let at = 0;
  for (let match = find(at); match !== undefined && match.index < limit; match = find(at)) {
    out += text.slice(at, match.index) + MASK;
    at = match.index + match.length;
  }
  const safeEnd = Math.max(at, limit);
  return { text: out + text.slice(at, safeEnd), rest: text.slice(safeEnd) };
}

/** A start of a value this long or longer at the very end of the output is masked too. */
const MIN_CUT_OFF = 4;

/** Length of the longest end of `text` that is a proper start of `pattern`, or 0. */
function cutOffLength(pattern: string, text: string): number {
  const from = Math.max(0, text.length - pattern.length + 1);
  for (let index = from; index <= text.length - MIN_CUT_OFF; index += 1) {
    const isStart = text.charCodeAt(index) === pattern.charCodeAt(0);
    if (isStart && pattern.startsWith(text.slice(index))) return text.length - index;
  }
  return 0;
}

/**
 * The output may end inside a value, e.g. when the program was killed while it printed one.
 * Such a start of a value is masked, so a stopped run passes on no part of it.
 */
function maskCutOff(patterns: readonly string[], text: string): string {
  const length = Math.max(0, ...patterns.map((pattern) => cutOffLength(pattern, text)));
  return length === 0 ? text : text.slice(0, -length) + MASK;
}

/**
 * A masker for the given values. A sliding window covers chunk boundaries: the last
 * (longest pattern - 1) characters wait for the next chunk, because they may be the start of
 * a value. Nothing of a value leaves before the whole value has been seen and replaced.
 */
export function createStreamMasker(values: readonly string[]): StreamMasker {
  const patterns = [...new Set(values.flatMap(maskPatterns))].sort(
    (left, right) => right.length - left.length,
  );
  const window = Math.max(0, ...patterns.map((pattern) => pattern.length - 1));
  let pending = '';
  const run = (text: string, limit: number): string => {
    const masked = maskUpTo(patterns, text, limit);
    pending = masked.rest;
    return masked.text;
  };
  return {
    push(chunk) {
      const text = pending + chunk;
      return run(text, characterBoundary(text, Math.max(0, text.length - window)));
    },
    end() {
      return maskCutOff(patterns, run(pending, pending.length));
    },
  };
}
