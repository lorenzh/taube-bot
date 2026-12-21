const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;

/**
 * The first `maxUnits` UTF-16 code units of `text`, one fewer when the cut would split a
 * surrogate pair, so the result never ends in half a character.
 */
export function cutAtCodePoint(text: string, maxUnits: number): string {
  return text.slice(0, safeEnd(text, maxUnits));
}

/** `text` cut to `maxUnits` code units in all, ending with `ellipsis` when it was cut. */
export function cutWithEllipsis(text: string, maxUnits: number, ellipsis: string): string {
  if (text.length <= maxUnits) return text;
  return `${cutAtCodePoint(text, maxUnits - ellipsis.length)}${ellipsis}`;
}

/** Where a cut at `end` must go so it does not split a surrogate pair. */
function safeEnd(text: string, end: number): number {
  if (end >= text.length || end <= 0) return end;
  return isHighSurrogate(text.charCodeAt(end - 1)) ? end - 1 : end;
}

/** Pieces of at most `maxUnits` code units each; no piece splits a surrogate pair. */
export function splitAtCodePoints(text: string, maxUnits: number): string[] {
  const parts: string[] = [];
  for (let start = 0; start < text.length;) {
    const end = safeEnd(text, start + maxUnits);
    // A pair wider than a whole piece (`maxUnits` of 1) still moves on.
    const next = end > start ? end : start + maxUnits;
    parts.push(text.slice(start, next));
    start = next;
  }
  return parts;
}
