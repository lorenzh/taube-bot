const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;

/**
 * `index`, or one less when it would split a surrogate pair, so a character that takes two
 * UTF-16 units is never cut in half between two frames.
 */
export function characterBoundary(text: string, index: number): number {
  return index > 0 && index < text.length && isHighSurrogate(text.charCodeAt(index - 1))
    ? index - 1
    : index;
}
