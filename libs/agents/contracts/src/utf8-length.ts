const ONE_BYTE_LIMIT = 0x80;
const TWO_BYTE_LIMIT = 0x800;
const THREE_BYTE_LIMIT = 0x10000;

function bytesOf(codePoint: number): number {
  if (codePoint < ONE_BYTE_LIMIT) return 1;
  if (codePoint < TWO_BYTE_LIMIT) return 2;
  return codePoint < THREE_BYTE_LIMIT ? 3 : 4;
}

/**
 * Length of a string in UTF-8 bytes. Contracts run in the browser and on Bun without
 * DOM or Bun types, so `TextEncoder` is not available to them.
 */
export function utf8Length(text: string): number {
  let length = 0;
  for (const character of text) {
    length += bytesOf(character.codePointAt(0) ?? 0);
  }
  return length;
}
