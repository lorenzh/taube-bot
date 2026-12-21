const ONE_BYTE_LIMIT = 0x80;
const TWO_BYTE_LIMIT = 0x800;
const THREE_BYTE_LIMIT = 0x10000;

/** UTF-8 length of a string; contracts run in the app too and have no `Buffer`. */
export function utf8Length(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code < ONE_BYTE_LIMIT) bytes += 1;
    else if (code < TWO_BYTE_LIMIT) bytes += 2;
    else if (code < THREE_BYTE_LIMIT) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}
