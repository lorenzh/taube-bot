const ESC = 0x1b;
const BEL = 0x07;
const DEL = 0x7f;
const SPACE = 0x20;
const TAB = 0x09;
const NEWLINE = 0x0a;
const CSI_FINAL_FROM = 0x40;
const CSI_FINAL_TO = 0x7e;

/** After `ESC [`: parameters, then a final byte from `@` to `~`. */
function csiEnd(text: string, from: number): number {
  let end = from;
  while (end < text.length) {
    const code = text.charCodeAt(end);
    end += 1;
    if (code >= CSI_FINAL_FROM && code <= CSI_FINAL_TO) break;
  }
  return end;
}

/** After `ESC ]`: an operating system command ends with BEL or with ESC and a backslash. */
function oscEnd(text: string, from: number): number {
  let end = from;
  while (end < text.length) {
    const code = text.charCodeAt(end);
    if (code === BEL) return end + 1;
    if (code === ESC) return Math.min(end + 2, text.length);
    end += 1;
  }
  return end;
}

/** Index after the escape sequence that starts at `at`; a short escape is two characters. */
function sequenceEnd(text: string, at: number): number {
  const kind = text[at + 1];
  if (kind === '[') return csiEnd(text, at + 2);
  if (kind === ']') return oscEnd(text, at + 2);
  return Math.min(at + 2, text.length);
}

const isText = (code: number) =>
  (code >= SPACE && code !== DEL) || code === TAB || code === NEWLINE;

/**
 * The text without terminal control: colour and cursor sequences (`ESC [ ... final`), operating
 * system commands (`ESC ] ... BEL`), two-byte escapes and other control characters. What a
 * setup script prints for a terminal would show as clutter in the plain text of the page;
 * line breaks and tabs stay. A carriage return that overwrites a line is dropped too.
 */
export function stripAnsi(text: string): string {
  let result = '';
  let at = 0;
  while (at < text.length) {
    const code = text.charCodeAt(at);
    if (code === ESC) {
      at = sequenceEnd(text, at);
      continue;
    }
    if (isText(code)) result += text[at];
    at += 1;
  }
  return result;
}
